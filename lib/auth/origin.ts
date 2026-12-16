import "server-only";

import { cacheLife } from "next/cache";

import { readAuthSettings, type AuthSettings } from "@/lib/auth/signup-gate";
import { currentSiteUrl } from "@/lib/site-url";

/**
 * The start of every link in Supabase emails: SITE_URL only, never the
 * address a request came in on (a preview address or a forged header could
 * end up in an email). null: not set up, so send no email.
 */
export function emailLinkBase(): string | null {
  const site = currentSiteUrl();
  return site.state === "ok" ? site.base : null;
}

async function fetchAuthSettings(): Promise<AuthSettings> {
  "use cache";
  // About a minute: a change in Supabase shows soon, without asking on every visit.
  cacheLife({ stale: 30, revalidate: 60, expire: 120 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase is not set up");
  const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error(`settings ${response.status}`);
  const settings = readAuthSettings(await response.json());
  if (!settings) throw new Error("settings unreadable");
  return settings;
}

/** Whether Supabase allows sign-ups and sends a confirm email. null if we could not ask (not remembered). */
export async function authSettings(): Promise<AuthSettings> {
  try {
    return await fetchAuthSettings();
  } catch {
    console.error("[auth] could not read Supabase sign-up settings");
    return null;
  }
}
