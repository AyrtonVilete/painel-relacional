"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { NEXUS_ORG_ID } from "@/lib/pdvnet/constants";
import type { Tables } from "@/types/database.types";
import { daysOpen, isSemData } from "@/lib/cobranca/pending";
import { buildGeralMessages, DEFAULT_GERAL_MESSAGE } from "@/lib/cobranca/geral-message";

const ticketIdSchema = z.string().uuid();

const URGENCY_LABELS = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
  critical: "Crítica",
} as const;

const URGENCY_COLORS = {
  low: 0x94a3b8,
  medium: 0x3b82f6,
  high: 0xf59e0b,
  critical: 0xef4444,
} as const;

// "2026-10-17" -> "17/10/2026", without going through Date (no timezone shift).
function formatDateOnly(value: string | null) {
  if (!value) return null;
  const [y, m, d] = value.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function truncate(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const MAX_CUSTOM_MESSAGE = 1000;

const PDVNET_TICKET_URL = "https://app.pdvnet.com.br/app/Chamado";

// The supervisor is tagged via a real Discord mention (<@userId> for a person,
// <@&roleId> for a role) kept in an env var, so the id never lives in code or
// the browser. Anything else is ignored rather than posted.
function supervisorMention() {
  const raw = process.env.DISCORD_COBRANCA_SUPERVISOR_MENTION?.trim();
  const match = raw?.match(/^<@(&?)(\d{15,25})>$/);
  if (!raw || !match) return null;
  return { text: raw, kind: match[1] ? ("roles" as const) : ("users" as const), id: match[2] };
}

// A plain text channel and a forum channel need differently shaped payloads
// (a forum post requires thread_name, a text channel rejects it), so each gets
// its own variable; whichever are configured receive the cobrança.
function cobrancaDestinations():
  | { destinations: { label: string; url: string; forum: boolean }[]; error?: undefined }
  | { destinations?: undefined; error: string } {
  const destinations: { label: string; url: string; forum: boolean }[] = [];
  const textUrl = process.env.DISCORD_COBRANCA_WEBHOOK_URL;
  const forumUrl = process.env.DISCORD_COBRANCA_FORUM_WEBHOOK_URL;
  if (textUrl) destinations.push({ label: "canal", url: textUrl, forum: false });
  if (forumUrl) destinations.push({ label: "fórum", url: forumUrl, forum: true });

  if (destinations.length === 0) return { error: "Webhook do Discord não configurado" };
  if (
    destinations.some(
      (d) => !/^https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\//.test(d.url)
    )
  ) {
    return { error: "Webhook do Discord inválido" };
  }
  return { destinations };
}

export async function getCobrancaOptions(): Promise<{ supervisorMention: boolean }> {
  return { supervisorMention: supervisorMention() !== null };
}

// The ticket data in the message is read back from the database by ticket id
// — the only things trusted from the browser are the id and the free-text
// note the person typed, so a tampered request can't make the bot post
// arbitrary ticket data to the channel.
//
// One click both sends the cobrança and marks it as done on the chamado; the
// updated chamado comes back so the board can refresh without a reload.
export async function sendCobrancaToDiscord(
  ticketId: string,
  options?: { message?: string; mentionSupervisor?: boolean }
): Promise<{
  error?: string;
  ticket?: Tables<"tickets">;
  // Sent to Discord but couldn't be recorded on the chamado.
  notMarked?: boolean;
}> {
  const parsedId = ticketIdSchema.safeParse(ticketId);
  if (!parsedId.success) return { error: "Chamado inválido" };

  const customMessage = (options?.message ?? "").trim();
  if (customMessage.length > MAX_CUSTOM_MESSAGE) {
    return { error: `A mensagem pode ter no máximo ${MAX_CUSTOM_MESSAGE} caracteres` };
  }
  const mention = options?.mentionSupervisor ? supervisorMention() : null;

  const resolved = cobrancaDestinations();
  if (!resolved.destinations) return { error: resolved.error };
  const destinations = resolved.destinations;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Não autenticado" };

  // RLS already limits this to tickets the caller can see.
  const { data: ticket } = await supabase
    .from("tickets")
    .select(
      "id, organization_id, ticket_number, title, description, urgency, deadline, execution_deadline, client_id, type_id, developer_id"
    )
    .eq("id", parsedId.data)
    .maybeSingle();
  if (!ticket) return { error: "Chamado não encontrado" };

  // The channel belongs to Nexus — never post another tenant's tickets to it.
  if (ticket.organization_id !== NEXUS_ORG_ID) {
    return { error: "Cobrança no Discord não disponível para esta organização" };
  }

  const [{ data: client }, { data: type }, { data: developer }, { data: profile }] =
    await Promise.all([
      ticket.client_id
        ? supabase.from("clients").select("name").eq("id", ticket.client_id).maybeSingle()
        : Promise.resolve({ data: null }),
      ticket.type_id
        ? supabase.from("ticket_types").select("name").eq("id", ticket.type_id).maybeSingle()
        : Promise.resolve({ data: null }),
      ticket.developer_id
        ? supabase.from("developers").select("name").eq("id", ticket.developer_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);

  const execution = formatDateOnly(ticket.execution_deadline);
  const deadline = formatDateOnly(ticket.deadline);

  const fields = [
    { name: "Cliente", value: client?.name ?? "—", inline: true },
    { name: "Tipo", value: type?.name ?? "—", inline: true },
    { name: "Urgência", value: URGENCY_LABELS[ticket.urgency], inline: true },
    {
      name: "Execução prevista",
      value: execution ?? "Não definida",
      inline: true,
    },
    ...(deadline ? [{ name: "Prazo", value: deadline, inline: true }] : []),
    { name: "Desenvolvedor", value: developer?.name ?? "Sem desenvolvedor", inline: true },
    // Right under the ticket data, as asked. It's inside the embed, so any
    // @mention typed here renders but never notifies — real pings go through
    // the supervisor checkbox below.
    ...(customMessage
      ? [{ name: "Mensagem", value: customMessage, inline: false }]
      : []),
  ];

  // Leads with the chamado's type ("Sugestão - #123 título", "Solicitação - …")
  // for both the embed title and the forum post name; "Cobrança" only as a
  // fallback when the chamado has no type set.
  const heading = `${type?.name ?? "Cobrança"} - #${ticket.ticket_number} ${ticket.title}`;

  const pdvnetUrl = `${PDVNET_TICKET_URL}/${ticket.ticket_number}`;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const painelUrl =
    siteUrl && !siteUrl.includes("localhost")
      ? `${siteUrl.replace(/\/$/, "")}/board?ticket=${ticket.id}`
      : null;
  const links = [
    `**Chamado [#${ticket.ticket_number}](${pdvnetUrl})**`,
    ...(painelUrl ? [`[Abrir no painel](${painelUrl})`] : []),
  ].join(" · ");

  const embed = {
    title: truncate(heading, 256),
    // Clicking the title also goes straight to the chamado in PDVNET.
    url: pdvnetUrl,
    description: `${links}\n\n${
      ticket.description ? truncate(ticket.description, 1500) : "Sem descrição."
    }`,
    color: URGENCY_COLORS[ticket.urgency],
    fields,
    footer: { text: `Gerada por ${profile?.full_name ?? user.email ?? "usuário"}` },
    timestamp: new Date().toISOString(),
  };

  // Forum posts are titled by thread_name (100 chars max); the date keeps
  // repeated cobranças for the same chamado distinguishable in the list.
  const today = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const threadName = truncate(
    heading,
    100 - ` (${today})`.length
  ).concat(` (${today})`);

  const results = await Promise.all(
    destinations.map(async (destination) => {
      try {
        const response = await fetch(destination.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // parse: [] stops a description containing @everyone/@here/@user
          // from actually pinging anyone; the only ping that can go out is
          // the one supervisor id explicitly allowed here.
          body: JSON.stringify({
            ...(mention ? { content: mention.text } : {}),
            embeds: [embed],
            allowed_mentions: mention
              ? { parse: [], [mention.kind]: [mention.id] }
              : { parse: [] },
            ...(destination.forum ? { thread_name: threadName } : {}),
          }),
          cache: "no-store",
        });
        return { label: destination.label, ok: response.ok };
      } catch {
        return { label: destination.label, ok: false };
      }
    })
  );

  const failed = results.filter((r) => !r.ok).map((r) => r.label);
  if (failed.length === results.length) {
    return { error: "O Discord recusou a mensagem de cobrança" };
  }
  const partialError =
    failed.length > 0
      ? `Cobrança enviada, mas falhou no ${failed.join(" e no ")} do Discord`
      : undefined;

  // At least one destination got the message, so the cobrança happened:
  // record it on the chamado (last_followup_at = now, which the database
  // turns into the next reminder date) — the same update the old "Marquei a
  // cobrança" button made, so the reminder dates and the dashboard's cobrança
  // stats move exactly as before.
  const { data: marked, error: markError } = await supabase
    .from("tickets")
    .update({ last_followup_at: new Date().toISOString() })
    .eq("id", ticket.id)
    .select()
    .single();
  if (markError || !marked) return { error: partialError, notMarked: true };

  return { error: partialError, ticket: marked };
}

const ticketIdsSchema = z.array(z.string().uuid()).min(1).max(50);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// "Cobrança geral": one message (split in parts if it is long) asking
// Development for the date of several chamados at once, sent to the same
// Discord webhook(s) as the individual cobrança.
//
// The browser only sends ids and the free-text note. Everything else is read
// back from the database, and a chamado that is not actually "sem data"
// (approved, open, no Execução prevista) is skipped, so a tampered request
// can't use this to broadcast arbitrary chamados. Each chamado is marked as
// cobrado (last_followup_at = now) only after the part that lists it was
// accepted by Discord.
export async function sendCobrancaGeralToDiscord(
  ticketIds: string[],
  options?: { message?: string; mentionSupervisor?: boolean }
): Promise<{
  error?: string;
  // How many chamados went out, and how many were left out because they are
  // no longer "sem data".
  sent?: number;
  skipped?: number;
  tickets?: Tables<"tickets">[];
  // Sent to Discord but couldn't be recorded on some chamados.
  notMarked?: number;
}> {
  const parsedIds = ticketIdsSchema.safeParse(ticketIds);
  if (!parsedIds.success) return { error: "Selecione de 1 a 50 chamados" };
  const ids = Array.from(new Set(parsedIds.data));

  const intro = (options?.message ?? "").trim();
  if (intro.length > MAX_CUSTOM_MESSAGE) {
    return { error: `A mensagem pode ter no máximo ${MAX_CUSTOM_MESSAGE} caracteres` };
  }
  const mention = options?.mentionSupervisor ? supervisorMention() : null;

  const resolved = cobrancaDestinations();
  if (!resolved.destinations) return { error: resolved.error };
  const destinations = resolved.destinations;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Não autenticado" };

  // RLS already limits this to tickets the caller can see.
  const { data: found } = await supabase
    .from("tickets")
    .select(
      "id, organization_id, ticket_number, title, status_id, client_id, type_id, approved, execution_deadline, created_at"
    )
    .in("id", ids);
  const inNexus = (found ?? []).filter((t) => t.organization_id === NEXUS_ORG_ID);
  if (inNexus.length === 0) return { error: "Chamados não encontrados" };

  const statusIds = Array.from(new Set(inNexus.map((t) => t.status_id)));
  const clientIds = Array.from(
    new Set(inNexus.map((t) => t.client_id).filter((id): id is string => Boolean(id)))
  );
  const typeIds = Array.from(
    new Set(inNexus.map((t) => t.type_id).filter((id): id is string => Boolean(id)))
  );
  const [{ data: statuses }, { data: clients }, { data: types }, { data: profile }] =
    await Promise.all([
      supabase.from("statuses").select("id, name, is_terminal, is_denied").in("id", statusIds),
      clientIds.length > 0
        ? supabase.from("clients").select("id, name").in("id", clientIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      typeIds.length > 0
        ? supabase.from("ticket_types").select("id, name").in("id", typeIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);

  const statusById = new Map((statuses ?? []).map((s) => [s.id, s]));
  const clientById = new Map((clients ?? []).map((c) => [c.id, c.name]));
  const typeById = new Map((types ?? []).map((t) => [t.id, t.name]));

  const eligible = inNexus.filter((t) => isSemData(t, statusById));
  const skipped = ids.length - eligible.length;
  if (eligible.length === 0) {
    return { error: "Nenhum dos chamados selecionados está sem data", skipped };
  }

  // Oldest first: they are the ones waiting the longest.
  const now = new Date();
  const ordered = [...eligible].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
  const items = ordered.map((t) => ({
    ticketNumber: t.ticket_number,
    title: t.title,
    clientName: t.client_id ? clientById.get(t.client_id) ?? null : null,
    typeName: t.type_id ? typeById.get(t.type_id) ?? null : null,
    stageName: statusById.get(t.status_id)?.name ?? "—",
    daysOpen: daysOpen(t.created_at, now),
    url: `${PDVNET_TICKET_URL}/${t.ticket_number}`,
  }));

  const messages = buildGeralMessages(items, intro || DEFAULT_GERAL_MESSAGE);

  const today = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(now);

  const updated: Tables<"tickets">[] = [];
  let sentCount = 0;
  let failedMessages = 0;
  let notMarked = 0;
  let cursor = 0;

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    const chunkTickets = ordered.slice(cursor, cursor + message.count);
    cursor += message.count;

    const embed = {
      title: truncate(message.title, 256),
      description: message.description,
      color: 0x6366f1,
      footer: { text: `Gerada por ${profile?.full_name ?? user.email ?? "usuário"}` },
      timestamp: now.toISOString(),
    };
    const threadName = truncate(`${message.title} (${today})`, 100);

    const results = await Promise.all(
      destinations.map(async (destination) => {
        try {
          const response = await fetch(destination.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            // Same guard as the individual cobrança: nothing in the text can
            // ping anyone; the only ping is the supervisor, on the first part.
            body: JSON.stringify({
              ...(mention && index === 0 ? { content: mention.text } : {}),
              embeds: [embed],
              allowed_mentions:
                mention && index === 0
                  ? { parse: [], [mention.kind]: [mention.id] }
                  : { parse: [] },
              ...(destination.forum ? { thread_name: threadName } : {}),
            }),
            cache: "no-store",
          });
          return response.ok;
        } catch {
          return false;
        }
      })
    );

    if (!results.some(Boolean)) {
      failedMessages += 1;
    } else {
      const { data: marked, error: markError } = await supabase
        .from("tickets")
        .update({ last_followup_at: new Date().toISOString() })
        .in(
          "id",
          chunkTickets.map((t) => t.id)
        )
        .select();
      sentCount += chunkTickets.length;
      if (markError || !marked) notMarked += chunkTickets.length;
      else updated.push(...marked);
    }

    // Discord webhooks allow about 5 messages per 2 seconds.
    if (index < messages.length - 1) await sleep(700);
  }

  if (sentCount === 0) {
    return { error: "O Discord recusou a mensagem de cobrança", skipped };
  }
  return {
    error:
      failedMessages > 0
        ? `Cobrança enviada para ${sentCount} de ${eligible.length} chamados: ${failedMessages} parte(s) foram recusadas pelo Discord`
        : undefined,
    sent: sentCount,
    skipped,
    tickets: updated,
    notMarked: notMarked || undefined,
  };
}
