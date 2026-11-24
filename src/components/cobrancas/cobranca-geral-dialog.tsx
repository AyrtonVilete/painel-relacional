"use client";

import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ErrorAlert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { getCobrancaOptions, sendCobrancaGeralToDiscord } from "@/lib/discord/actions";
import { DEFAULT_GERAL_MESSAGE } from "@/lib/cobranca/geral-message";
import type { Tables } from "@/types/database.types";

const MAX_MESSAGE = 1000;

export type GeralSelection = { id: string; number: number; title: string; clientName: string | null };

export function CobrancaGeralDialog({
  selection,
  onClose,
  onSent,
}: {
  selection: GeralSelection[];
  onClose: () => void;
  // The chamados after the cobrança was recorded on them.
  onSent: (tickets: Tables<"tickets">[]) => void;
}) {
  const { showToast } = useToast();
  const [message, setMessage] = useState(DEFAULT_GERAL_MESSAGE);
  const [canMentionSupervisor, setCanMentionSupervisor] = useState(false);
  const [mentionSupervisor, setMentionSupervisor] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCobrancaOptions().then((options) => {
      if (cancelled) return;
      setCanMentionSupervisor(options.supervisorMention);
      setMentionSupervisor(options.supervisorMention);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSending(true);
    const result = await sendCobrancaGeralToDiscord(
      selection.map((item) => item.id),
      { message, mentionSupervisor }
    );
    setIsSending(false);

    // Even a partial send counts: whatever went out was recorded on its chamados.
    if (result.tickets && result.tickets.length > 0) onSent(result.tickets);

    if (result.error) {
      setError(result.error);
      return;
    }

    const skippedNote = result.skipped
      ? ` (${result.skipped} ${result.skipped === 1 ? "chamado ficou" : "chamados ficaram"} de fora por já não estarem sem data)`
      : "";
    showToast(
      result.notMarked
        ? `Cobrança enviada para o Discord, mas não foi possível registrá-la em ${result.notMarked} chamado(s)`
        : `Cobrança de ${result.sent} ${result.sent === 1 ? "chamado enviada" : "chamados enviada"} para o Discord e registrada${skippedNote}`,
      result.notMarked ? "error" : "success"
    );
    onClose();
  }

  const count = selection.length;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Cobrança geral — ${count} ${count === 1 ? "chamado" : "chamados"}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Vai uma única mensagem no Discord pedindo a data de cada chamado abaixo (número com
          link do PDVNET, cliente, tipo, dias em aberto e etapa). Ao enviar, a cobrança fica
          registrada em cada um.
        </p>

        <ul className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2.5 text-sm dark:border-slate-800">
          {selection.map((item) => (
            <li key={item.id} className="flex gap-2 text-slate-700 dark:text-slate-300">
              <span className="shrink-0 font-medium tabular-nums">#{item.number}</span>
              <span className="min-w-0 truncate">
                {item.clientName ? `${item.clientName} · ` : ""}
                {item.title}
              </span>
            </li>
          ))}
        </ul>

        <div>
          <Label htmlFor="cobrancaGeralMessage">Mensagem</Label>
          <Textarea
            id="cobrancaGeralMessage"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={MAX_MESSAGE}
            rows={4}
          />
          <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">
            {message.length}/{MAX_MESSAGE}
          </p>
        </div>

        {canMentionSupervisor && (
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={mentionSupervisor}
              onChange={(e) => setMentionSupervisor(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800"
            />
            Marcar o supervisor de desenvolvimento
          </label>
        )}

        {error && <ErrorAlert>{error}</ErrorAlert>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" isLoading={isSending}>
            <Send className="h-4 w-4" aria-hidden />
            Enviar cobrança de {count} {count === 1 ? "chamado" : "chamados"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
