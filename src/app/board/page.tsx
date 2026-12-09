import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth/get-user";
import { AppHeader } from "@/components/layout/app-header";
import { KanbanBoard } from "@/components/board/kanban-board";
import { getCurrentMembership } from "@/lib/org/get-current-membership";
import { parseBoardFilters } from "@/lib/board/layout-preferences";
import { NEXUS_ORG_ID } from "@/lib/pdvnet/constants";
import { isCobrancaDue, isSemData } from "@/lib/cobranca/pending";
import { SemDataBanner } from "@/components/cobrancas/sem-data-banner";

// This page renders per-user data (membership role, org, tickets) fetched
// via Supabase REST calls. Next.js's fetch cache can otherwise serve one
// user's cached response to a different user's request on the same route
// — force fully dynamic, uncached rendering.
export const dynamic = "force-dynamic";

export default async function BoardPage({
  searchParams,
}: {
  searchParams: { ticket?: string; comment?: string };
}) {
  const initialTicketId = searchParams.ticket;
  const initialCommentId = searchParams.comment;
  const supabase = await createClient();

  const user = await getUser();

  const membership = await getCurrentMembership();

  if (!membership) {
    return null;
  }

  const organizationId = membership.organization_id;
  const isNexus = organizationId === NEXUS_ORG_ID;

  // Two rounds instead of five one after the other. Everything that only
  // needs the organization id goes out together first; what needs the board
  // id (or the member ids) comes right after. Each round trip to Supabase has
  // a real cost, so fewer rounds is the cheapest speed-up there is.
  const [
    { data: board },
    { data: clients },
    { data: ticketTypes },
    { data: developers },
    // Scoped by organization_id first (rather than fetching every profile
    // RLS happens to let this user see) so the query's own filter — not
    // just RLS — expresses "this org's members".
    { data: orgMemberships },
    followupPolicies,
  ] = await Promise.all([
    supabase
      .from("boards")
      .select("id, name")
      .eq("organization_id", organizationId)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("clients")
      .select("*")
      .eq("organization_id", organizationId)
      .order("name"),
    supabase
      .from("ticket_types")
      .select("*")
      .eq("organization_id", organizationId)
      .order("name"),
    supabase
      .from("developers")
      .select("id, name")
      .eq("organization_id", organizationId)
      .order("name"),
    supabase.from("memberships").select("user_id").eq("organization_id", organizationId),
    // Only the Nexus organization uses the sign-in alert that reads these.
    isNexus
      ? supabase
          .from("followup_policies")
          .select("urgency, interval_hours")
          .eq("organization_id", organizationId)
      : Promise.resolve(null),
  ]);

  if (!board) {
    return null;
  }

  const orgMemberUserIds = (orgMemberships ?? []).map((m) => m.user_id);

  const [
    { data: statuses, error: statusesError },
    { data: tickets, error: ticketsError },
    { data: sprints },
    { data: layoutPreferences },
    { data: members },
  ] = await Promise.all([
    supabase
      .from("statuses")
      .select("*")
      .eq("board_id", board.id)
      .order("order", { ascending: true }),
    supabase.from("tickets").select("*").eq("board_id", board.id),
    supabase.from("sprints").select("*").eq("board_id", board.id).order("start_date"),
    supabase
      .from("layout_preferences")
      .select("layout_json")
      .eq("board_id", board.id)
      .eq("user_id", user?.id ?? "")
      .maybeSingle(),
    orgMemberUserIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", orgMemberUserIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
  ]);

  const membersById = new Map(
    (members ?? []).map((m) => [m.id, m.full_name ?? "Sem nome"])
  );

  const initialFilters = parseBoardFilters(layoutPreferences?.layout_json);

  // Sign-in alert for the Nexus organization: approved chamados still without a
  // date whose cobrança is due (never cobrado, or past the interval set for its
  // urgency in /settings/followup). The full list lives in /cobrancas.
  let semDataCount = 0;
  if (isNexus) {
    const intervalHoursByUrgency = Object.fromEntries(
      (followupPolicies?.data ?? []).map((p) => [p.urgency, p.interval_hours])
    );
    const statusFlagsById = new Map((statuses ?? []).map((s) => [s.id, s]));
    const now = new Date();
    semDataCount = (tickets ?? []).filter(
      (t) => isSemData(t, statusFlagsById) && isCobrancaDue(t, intervalHoursByUrgency, now)
    ).length;
  }

  const canApprove = membership.role === "admin" || membership.role === "approver";
  const isAdmin = membership.role === "admin";

  return (
    <div className="flex h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <AppHeader
        orgName={membership.organizations?.name ?? "Painel Relacional"}
        orgLogoUrl={membership.organizations?.logo_url}
        organizationId={membership.organization_id}
        userEmail={user?.email}
        role={membership.role}
        isAdmin={isAdmin}
        active="board"
        currentUserId={user?.id ?? ""}
        membersById={membersById}
      />

      <SemDataBanner count={semDataCount} />

      <div className="mx-auto flex w-full min-w-0 max-w-[100rem] flex-1 overflow-hidden">
        {statusesError || ticketsError ? (
          <div className="flex flex-1 items-center justify-center px-6 text-center">
            <p className="text-sm text-red-600 dark:text-red-400">
              Não foi possível carregar o quadro. Tente recarregar a página.
            </p>
          </div>
        ) : statuses && statuses.length > 0 ? (
          <KanbanBoard
            boardId={board.id}
            organizationId={membership.organization_id}
            statuses={statuses}
            initialTickets={tickets ?? []}
            clients={clients ?? []}
            ticketTypes={ticketTypes ?? []}
            sprints={sprints ?? []}
            membersById={membersById}
            developers={developers ?? []}
            currentUserId={user?.id ?? ""}
            initialFilters={initialFilters}
            canApprove={canApprove}
            isAdmin={isAdmin}
            initialTicketId={initialTicketId}
            initialCommentId={initialCommentId}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center px-6 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Este quadro ainda não tem colunas configuradas.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
