import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// The signed-in user, asked of Supabase Auth once per request no matter how
// many layouts, pages and helpers want it. `auth.getUser()` is a network call
// (it validates the session live, which is what makes an approval or a
// revocation take effect immediately), and a single page used to pay for it
// two or three times, one after the other.
//
// React's `cache()` is scoped to one request: it never carries a user from one
// request to another, so this is safe for per-user data. Do NOT replace it
// with `unstable_cache`, which is shared across requests.
export const getUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});
