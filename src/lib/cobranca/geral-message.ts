// Builds the text of the "cobrança geral" sent to Discord: one message that
// asks Development for the date of several chamados at once. Pure functions
// (no imports from the app) so the layout and the size limits can be tested
// without sending anything.

export const DEFAULT_GERAL_MESSAGE =
  "Pessoal, poderiam informar a previsão de data de início e de entrega dos chamados abaixo? Todos já estão aprovados e ainda estão sem data.";

export const DEFAULT_INDIVIDUAL_MESSAGE =
  "Pessoal, poderiam informar a previsão de data deste chamado? Ele já está aprovado e ainda está sem data.";

export type GeralItem = {
  ticketNumber: number;
  title: string;
  clientName: string | null;
  typeName: string | null;
  stageName: string;
  daysOpen: number;
  url: string;
};

// Discord allows 4096 characters in an embed description; stay well under it
// so the intro and the "(parte 1/2)" title always fit.
const MAX_DESCRIPTION = 3800;
const MAX_TITLE_IN_LINE = 120;

function truncate(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function itemLine(item: GeralItem): string {
  const days = `${item.daysOpen} ${item.daysOpen === 1 ? "dia" : "dias"} em aberto`;
  const head = [
    `**[#${item.ticketNumber}](${item.url})**`,
    item.clientName ?? "Sem cliente",
    item.typeName ?? "Sem tipo",
    days,
    item.stageName,
  ].join(" · ");
  return `${head}\n${truncate(item.title.replace(/\s+/g, " ").trim(), MAX_TITLE_IN_LINE)}`;
}

export type GeralMessage = { title: string; description: string; count: number };

// Splits the chamados into as many messages as needed to respect the embed
// size limit, keeping their order. The intro (the editable message) goes only
// on the first one.
export function buildGeralMessages(items: GeralItem[], intro: string): GeralMessage[] {
  const trimmedIntro = intro.trim();
  const groups: { lines: string[]; size: number }[] = [];
  let current = { lines: [] as string[], size: trimmedIntro ? trimmedIntro.length + 2 : 0 };

  for (const item of items) {
    const line = itemLine(item);
    const cost = line.length + 2;
    if (current.lines.length > 0 && current.size + cost > MAX_DESCRIPTION) {
      groups.push(current);
      current = { lines: [], size: 0 };
    }
    current.lines.push(line);
    current.size += cost;
  }
  if (current.lines.length > 0) groups.push(current);

  return groups.map((group, index) => {
    const part = groups.length > 1 ? ` (parte ${index + 1}/${groups.length})` : "";
    const body = group.lines.join("\n\n");
    return {
      title: `Cobrança de data · ${items.length} ${items.length === 1 ? "chamado" : "chamados"}${part}`,
      description: index === 0 && trimmedIntro ? `${trimmedIntro}\n\n${body}` : body,
      count: group.lines.length,
    };
  });
}
