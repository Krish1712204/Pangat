import "server-only";

import { createClient } from "@supabase/supabase-js";

// Supabase client with the SECRET key. It skips every security rule.
// Use it only in server code for guest actions (place_order, calc_bill,
// guest_request, confirm_online_payment) and, after checking the caller is the
// owner, to add a staff member. Never use it on staff pages otherwise.
// "server-only" above makes the build fail if browser code imports this file.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new Error(
      "Supabase is not set up: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is missing in .env.local.",
    );
  }

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
