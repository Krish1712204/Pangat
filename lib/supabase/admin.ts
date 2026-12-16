import "server-only";

import { createClient } from "@supabase/supabase-js";

// Supabase client with the SECRET key. It skips every security rule.
// CLAUDE.md rule 5: import it ONLY in lib/staff-admin.ts (managing staff,
// after checking the caller is the owner) and lib/guest.ts (guest pages).
// "server-only" above makes the build fail if browser code imports this file.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new Error(
      "Supabase is not set up: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is missing (.env.local on a computer, Vercel → Settings → Environment Variables on Vercel).",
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
