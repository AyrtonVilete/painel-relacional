"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { ExternalLink, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/board/filter-chip";
import { CobrancaDialog } from "@/components/board/cobranca-dialog";
import { CobrancaGeralDialog } from "@/components/cobrancas/cobranca-geral-dialog";
import { daysOpen, isCobrancaDue } from "@/lib/cobranca/pending";
import { DEFAULT_INDIVIDUAL_MESSAGE } from "@/lib/cobranca/geral-message";
import { formatApprovedAt } from "@/lib/tickets/approval-date";
import type { Tables } from "@/types/database.types";

export type CobrancaRow = {
  id: string;
  number: number;
  title: string;
  clientId: string | null;
  clientName: string | null;
  typeName: string | null;
  stageName: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  urgency: string;
  lastFollowupAt: string | null;
};

const PDVNET_TICKET_URL = "https://app.pdvnet.com.br/app/Chamado";
const MAX_PER_SEND = 50;

function formatDay(iso: string) {
  return formatApprovedAt(iso).split(" ")[0];
}

export function CobrancasView({
  initialRows,
  intervalHoursByUrgency,
  awaitingApprovalWithoutDate,
}: {
  initialRows: CobrancaRow[];
  intervalHoursByUrgency: Record<string, number>;
  awaitingApprovalWithoutDate: number;
}) {
  const [rows, setRows] = useState(initialRows);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [clientFilter, setClientFilter] = useState<string[]>([]);
  const [requesterFilter, setRequesterFilter] = useState<string[]>([]);
  const [onlyDue, setOnlyDue] = useState(false);
  const [single, setSingle] = useState<CobrancaRow | null>(null);
  const [showGeral, setShowGeral] = useState(false);

  const now = useMemo(() => new Date(), []);

  const clientOptions = useMemo(() => {
    const map = new Map<string, string>();
    let hasNone = false;
    for (const r of rows) {
      if (r.clientId && r.clientName) map.set(r.clientId, r.clientName);
      else hasNone = true;
    }
    const options = Array.from(map, ([value, label]) => ({ value, label })).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
    return hasNone ? [{ value: "none", label: "Sem cliente" }, ...options] : options;
  }, [rows]);

  const requesterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) map.set(r.createdBy, r.createdByName);
    return Array.from(map, ([value, label]) => ({ value, label })).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
  }, [rows]);

  const visibleRows = useMemo(() => {
    let result = rows;
    if (clientFilter.length > 0) {
      result = result.filter((r) => clientFilter.includes(r.clientId ?? "none"));
    }
    if (requesterFilter.length > 0) {
      result = result.filter((r) => requesterFilter.includes(r.createdBy));
    }
    if (onlyDue) {
      result = result.filter((r) =>
        isCobrancaDue(
          { urgency: r.urgency, last_followup_at: r.lastFollowupAt },
          intervalHoursByUrgency,
          now
        )
      );
    }
    // Waiting the longest first.
    return [...result].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [rows, clientFilter, requesterFilter, onlyDue, intervalHoursByUrgency, now]);

  // Only what is on screen can be sent, so a filter never leaves a hidden
  // chamado in the selection.
  const selectedVisible = visibleRows.filter((r) => selected.has(r.id));
  const allVisibleSelected =
    visibleRows.length > 0 && selectedVisible.length === visibleRows.length;
  const hasFilters = clientFilter.length > 0 || requesterFilter.length > 0 || onlyDue;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleRows.forEach((r) => next.delete(r.id));
      else visibleRows.forEach((r) => next.add(r.id));
      return next;
    });
  }

  function applySent(tickets: Tables<"tickets">[]) {
    const byId = new Map(tickets.map((t) => [t.id, t]));
    setRows((prev) =>
      prev.map((r) => {
        const updated = byId.get(r.id);
        return updated ? { ...r, lastFollowupAt: updated.last_followup_at } : r;
      })
    );
    setSelected((prev) => {
      const next = new Set(prev);
      tickets.forEach((t) => next.delete(t.id));
      return next;
    });
  }

  const tooMany = selectedVisible.length > MAX_PER_SEND;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Cobranças</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            Chamados aprovados que ainda estão sem data. Quem define a data é o time de
            desenvolvimento, então aqui só dá para cobrar: individualmente ou vários de uma vez,
            pelo Discord.
          </p>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {rows.length} {rows.length === 1 ? "chamado" : "chamados"} sem data
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Nenhum chamado aprovado está sem data.
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Quando um chamado for aprovado e o desenvolvimento ainda não tiver informado a
            data, ele aparece aqui.
          </p>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            {clientOptions.length > 0 && (
              <FilterChip
                label="Cliente"
                options={clientOptions}
                selected={clientFilter}
                onApply={setClientFilter}
              />
            )}
            <FilterChip
              label="Registrado por"
              options={requesterOptions}
              selected={requesterFilter}
              onApply={setRequesterFilter}
            />
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={onlyDue}
                onChange={(e) => setOnlyDue(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800"
              />
              Só com cobrança devida
            </label>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setClientFilter([]);
                  setRequesterFilter([]);
                  setOnlyDue(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Limpar filtros
              </button>
            )}

            <div className="ml-auto flex items-center gap-2">
              {tooMany && (
                <span className="text-xs text-red-600 dark:text-red-400">
                  Selecione no máximo {MAX_PER_SEND} por envio
                </span>
              )}
              <Button
                type="button"
                disabled={selectedVisible.length === 0 || tooMany}
                onClick={() => setShowGeral(true)}
              >
                <Send className="h-4 w-4" aria-hidden />
                Cobrar selecionados
                {selectedVisible.length > 0 ? ` (${selectedVisible.length})` : ""}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[64rem] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="w-10 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAll}
                      aria-label="Selecionar todos os chamados da lista"
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800"
                    />
                  </th>
                  <th className="px-3 py-2.5">Chamado</th>
                  <th className="px-3 py-2.5">Cliente</th>
                  <th className="px-3 py-2.5">Assunto</th>
                  <th className="px-3 py-2.5">Tipo</th>
                  <th className="px-3 py-2.5 text-right">Dias em aberto</th>
                  <th className="px-3 py-2.5">Etapa</th>
                  <th className="px-3 py-2.5">Registrado por</th>
                  <th className="px-3 py-2.5">Última cobrança</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const due = isCobrancaDue(
                    { urgency: row.urgency, last_followup_at: row.lastFollowupAt },
                    intervalHoursByUrgency,
                    now
                  );
                  const isSelected = selected.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      className={clsx(
                        "border-b border-slate-100 last:border-b-0 dark:border-slate-800/70",
                        isSelected && "bg-indigo-50/60 dark:bg-indigo-950/20"
                      )}
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggle(row.id)}
                          aria-label={`Selecionar o chamado ${row.number}`}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800"
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <a
                          href={`${PDVNET_TICKET_URL}/${row.number}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium tabular-nums text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          #{row.number}
                          <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                        <Link
                          href={`/board?ticket=${row.id}`}
                          className="ml-2 text-xs text-slate-500 hover:underline dark:text-slate-400"
                        >
                          Quadro
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-300">
                        {row.clientName ?? <span className="text-slate-400">Sem cliente</span>}
                      </td>
                      <td className="min-w-[16rem] max-w-[24rem] px-3 py-2.5 text-slate-900 dark:text-slate-100">
                        <span className="line-clamp-2">{row.title}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-300">
                        {row.typeName ?? <span className="text-slate-400">Sem tipo</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {daysOpen(row.createdAt, now)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-300">
                        {row.stageName}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-300">
                        {row.createdByName}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {row.lastFollowupAt ? (
                          <span className="text-slate-700 dark:text-slate-300">
                            {formatDay(row.lastFollowupAt)}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">Nunca</span>
                        )}
                        <span
                          className={clsx(
                            "ml-2 rounded-full px-2 py-0.5 text-xs font-medium",
                            due
                              ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                              : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                          )}
                        >
                          {due ? "Cobrar" : "Em dia"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Button
                          type="button"
                          variant="secondary"
                          className="px-3 py-1.5"
                          onClick={() => setSingle(row)}
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden />
                          Cobrar
                        </Button>
                      </td>
                    </tr>
                  );
                })}
                {visibleRows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-3 py-8 text-center text-slate-500 dark:text-slate-400">
                      Nenhum chamado com esses filtros.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {awaitingApprovalWithoutDate > 0 && (
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
          {awaitingApprovalWithoutDate}{" "}
          {awaitingApprovalWithoutDate === 1 ? "chamado sem data ainda não foi aprovado e não entra" : "chamados sem data ainda não foram aprovados e não entram"}{" "}
          aqui: só chamado aprovado pode ter data.
        </p>
      )}

      {single && (
        <CobrancaDialog
          ticketId={single.id}
          ticketNumber={single.number}
          defaultMessage={DEFAULT_INDIVIDUAL_MESSAGE}
          onClose={() => setSingle(null)}
          onSent={(ticket) => applySent([ticket])}
        />
      )}
      {showGeral && (
        <CobrancaGeralDialog
          selection={selectedVisible.map((r) => ({
            id: r.id,
            number: r.number,
            title: r.title,
            clientName: r.clientName,
          }))}
          onClose={() => setShowGeral(false)}
          onSent={applySent}
        />
      )}
    </>
  );
}
