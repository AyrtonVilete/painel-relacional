import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth/get-user";

// Memoized per request (React `cache()`): the settings layout and the page
// under it both ask for the membership, and every page used to repeat the
// user lookup too. Scoped to a single request, so it cannot leak between users.
export const getCurrentMembership = cache(async () => {
  const user = await getUser();

  if (!user) return null;

  const supabase = await createClient();

  // RLS on `memberships` allows seeing every member row in any org you
  // belong to (needed for the members-list feature), not just your own —
  // so this must filter to the current user explicitly. Without it,
  // `.limit(1)` returns an arbitrary row from the org (in practice, the
  // first-created membership), silently reporting a different member's
  // role as your own.
  const { data } = await supabase
    .from("memberships")
    .select("role, organization_id, organizations(name, logo_url)")
    .eq("user_id", user.id)
    .maybeSingle();

  return data;
});
