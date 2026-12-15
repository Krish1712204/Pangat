import "server-only";

import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

// Supabase client for Server Components, Server Actions and Route Handlers,
// acting as the signed-in staff member (read from the login cookie).
// The database security rules apply. Make a new one for every request.
export async function createClient() {
  const cookieStore = await cookies();
  // Supabase reads the clock (Date.now) to check if the login has expired.
  // With Partial Prefetching, Next.js may prerender with the real cookie,
  // and a clock read there is an error. io() keeps everything that uses
  // this client out of the prerender. In actions and real requests it
  // returns at once.
  await io();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Server Components cannot set cookies. That is fine:
            // proxy.ts refreshes the login cookie on every request.
          }
        },
      },
    },
  );
}
