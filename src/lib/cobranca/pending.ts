// Which chamados the "Cobranças" screen and the sign-in alert are about.
// Pure functions, no imports from the app: used on the server and in the
// browser, and easy to test on their own.

const DAY_MS = 24 * 60 * 60 * 1000;

export type PendingTicket = {
  approved: boolean;
  status_id: string;
  urgency: string;
  created_at: string;
  execution_deadline: string | null;
  last_followup_at: string | null;
};

type StatusFlags = { is_terminal: boolean; is_denied: boolean };

// Only an approved chamado can have a date: the date is the Development
// team's answer after approval. So "sem data" means approved, still open
// (not concluded, not denied) and with no Execução prevista. The mark that
// counts is the one the Aprovar button sets, same as the approval date.
export function isSemData(
  ticket: Pick<PendingTicket, "approved" | "status_id" | "execution_deadline">,
  statusById: Map<string, StatusFlags>
): boolean {
  if (!ticket.approved || ticket.execution_deadline) return false;
  const status = statusById.get(ticket.status_id);
  if (!status) return false;
  return !status.is_terminal && !status.is_denied;
}

// Whole days since the chamado was registered.
export function daysOpen(createdAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / DAY_MS));
}

// A new cobrança is due when the chamado was never cobrado, or the last one is
// older than the interval set for its urgency in /settings/followup (the same
// intervals the late-chamado reminder uses). Without an interval for that
// urgency, only a never-cobrado chamado counts as due.
export function isCobrancaDue(
  ticket: Pick<PendingTicket, "urgency" | "last_followup_at">,
  intervalHoursByUrgency: Record<string, number>,
  now: Date = new Date()
): boolean {
  if (!ticket.last_followup_at) return true;
  const hours = intervalHoursByUrgency[ticket.urgency];
  if (hours === undefined) return false;
  return now.getTime() - new Date(ticket.last_followup_at).getTime() >= hours * 60 * 60 * 1000;
}
