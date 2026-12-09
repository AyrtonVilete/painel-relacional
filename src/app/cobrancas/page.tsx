import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth/get-user";
import { AppHeader } from "@/components/layout/app-header";
import { getCurrentMembership } from "@/lib/org/get-current-membership";
import { NEXUS_ORG_ID } from "@/lib/pdvnet/constants";
import { isSemData } from "@/lib/cobranca/pending";
import { CobrancasView, type CobrancaRow } from "@/components/cobrancas/cobrancas-view";

export const metadata: Metadata = { title: "Cobranças · Painel Relacional" };

// Per-user (membership/org) data, same caching caveat as /board and /dashboard.
export const dynamic = "force-dynamic";

type StatusLite = { id: string; name: string; is_terminal: boolean; is_denied: boolean };

export default async function CobrancasPage() {
  const supabase = await createClient();

  const user = await getUser();

  const membership = await getCurrentMembership();

  if (!membership) {
    return null;
  }

  // The cobrança goes to Nexus's own Discord channel, so, like the PDVNET
  // panels, this is for the Nexus organization only (every member of it).
  if (membership.organization_id !== NEXUS_ORG_ID) {
    redirect("/dashboard");
  }

  const { data: boards } = await supabase
    .from("boards")
    .select("id")
    .eq("organization_id", membership.organization_id);
  const boardIds = (boards ?? []).map((b) => b.id);

  const [
    { data: statuses },
    { data: tickets },
    { data: clients },
    { data: ticketTypes },
    { data: policies },
    { data: orgMemberships },
  ] = await Promise.all([
    boardIds.length > 0
      ? supabase
          .from("statuses")
          .select("id, name, is_terminal, is_denied")
          .in("board_id", boardIds)
      : Promise.resolve({ data: [] as StatusLite[] }),
    supabase
      .from("tickets")
      .select(
        "id, ticket_number, title, status_id, client_id, type_id, created_by, created_at, approved, urgency, execution_deadline, last_followup_at"
      )
      .eq("organization_id", membership.organization_id),
    supabase.from("clients").select("id, name").eq("organization_id", membership.organization_id),
    supabase
      .from("ticket_types")
      .select("id, name")
      .eq("organization_id", membership.organization_id),
    supabase
      .from("followup_policies")
      .select("urgency, interval_hours")
      .eq("organization_id", membership.organization_id),
    supabase.from("memberships").select("user_id").eq("organization_id", membership.organization_id),
  ]);

  const orgMemberUserIds = (orgMemberships ?? []).map((m) => m.user_id);
  const { data: memberProfiles } =
    orgMemberUserIds.length > 0
      ? await supabase.from("profiles").select("id, full_name").in("id", orgMemberUserIds)
      : { data: [] };
  const membersById = new Map((memberProfiles ?? []).map((p) => [p.id, p.full_name ?? "Sem nome"]));

  const statusById = new Map((statuses ?? []).map((s) => [s.id, s]));
  const clientById = new Map((clients ?? []).map((c) => [c.id, c.name]));
  const typeById = new Map((ticketTypes ?? []).map((t) => [t.id, t.name]));

  const rows: CobrancaRow[] = (tickets ?? [])
    .filter((t) => isSemData(t, statusById))
    .map((t) => ({
      id: t.id,
      number: t.ticket_number,
      title: t.title,
      clientId: t.client_id,
      clientName: t.client_id ? clientById.get(t.client_id) ?? null : null,
      typeName: t.type_id ? typeById.get(t.type_id) ?? null : null,
      stageName: statusById.get(t.status_id)?.name ?? "—",
      createdBy: t.created_by,
      createdByName: membersById.get(t.created_by) ?? "Sem nome",
      createdAt: t.created_at,
      urgency: t.urgency,
      lastFollowupAt: t.last_followup_at,
    }));

  // Same kind of chamado, but not approved yet: it can't have a date, so it
  // stays off the list; the count is shown so nobody wonders where it went.
  const awaitingApprovalWithoutDate = (tickets ?? []).filter((t) => {
    const status = statusById.get(t.status_id);
    return (
      status && !status.is_terminal && !status.is_denied && !t.approved && !t.execution_deadline
    );
  }).length;

  const intervalHoursByUrgency = Object.fromEntries(
    (policies ?? []).map((p) => [p.urgency, p.interval_hours])
  );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <AppHeader
        orgName={membership.organizations?.name ?? "Painel Relacional"}
        orgLogoUrl={membership.organizations?.logo_url}
        organizationId={membership.organization_id}
        userEmail={user?.email}
        role={membership.role}
        isAdmin={membership.role === "admin"}
        active="cobrancas"
        currentUserId={user?.id ?? ""}
        membersById={membersById}
      />

      <main className="mx-auto w-full max-w-[100rem] flex-1 px-6 py-8">
        <CobrancasView
          initialRows={rows}
          intervalHoursByUrgency={intervalHoursByUrgency}
          awaitingApprovalWithoutDate={awaitingApprovalWithoutDate}
        />
      </main>
    </div>
  );
}
