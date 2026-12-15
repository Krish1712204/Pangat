import { createBrowserClient } from "@supabase/ssr";

// Supabase client for browser code ("use client" components) on STAFF pages.
// It uses only the public URL and the publishable key, so the database
// security rules always apply.
// Guest pages must never use this: guests talk to our Next.js server only.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      // Live updates keep their connection alive from a Web Worker, built in
      // the browser (no outside script). Browsers slow down timers in hidden
      // tabs, but not in workers, so a counter tab behind others stays live.
      realtime: { worker: true },
    },
  );
}
