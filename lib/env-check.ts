// Checks the environment variables when the app is built and when the
// server starts. Every message names the variable, NEVER its value.
// Errors stop the build. Warnings let it go on.
// Only a relative import, so Node's test runner can load it directly.

import { readSiteUrl } from "./site-url.ts";

export type EnvCheck = { errors: string[]; warnings: string[] };
type Env = Record<string, string | undefined>;

/** Every variable the app reads. secret: never shown to browsers; type "Secret" in Vercel (the others: "Config"). */
export const ENV_VARS = [
  { name: "NEXT_PUBLIC_SUPABASE_URL", secret: false },
  { name: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", secret: false },
  { name: "SUPABASE_SECRET_KEY", secret: true },
  { name: "SITE_URL", secret: false },
] as const;

const SECRET_WORDS = /SECRET|PRIVATE|PASSWORD|SERVICE_ROLE|WEBHOOK/i;

/** The role inside an old-style Supabase key (a JWT): "anon", "service_role", or null. */
function jwtRole(value: string): string | null {
  const parts = value.split(".");
  if (parts.length !== 3 || !value.startsWith("eyJ")) return null;
  try {
    const json = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
    const role = (JSON.parse(json) as { role?: unknown }).role;
    return typeof role === "string" ? role : null;
  } catch {
    return null;
  }
}

const isSecretKey = (value: string) => value.startsWith("sb_secret_") || jwtRole(value) === "service_role";
const isPublishableKey = (value: string) => value.startsWith("sb_publishable_") || jwtRole(value) === "anon";

/** onVercel: process.env.VERCEL === "1". */
export function checkEnv(env: Env, onVercel: boolean): EnvCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const where = onVercel ? "Vercel → Settings → Environment Variables" : ".env.local";
  const then = onVercel ? "then deploy again" : "then restart the app";
  const value = (name: string) => (env[name] ?? "").trim();
  const missing = (name: string) => errors.push(`${name} is missing. Add it in ${where}, ${then}.`);

  // Supabase address: browsers get it, so it must be the project's https address.
  const url = value("NEXT_PUBLIC_SUPABASE_URL");
  if (!url) missing("NEXT_PUBLIC_SUPABASE_URL");
  else {
    let parsed: URL | null = null;
    try {
      parsed = new URL(url);
    } catch {
      parsed = null;
    }
    const localHttp = parsed?.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(parsed.hostname);
    if (!parsed || (parsed.protocol !== "https:" && !(localHttp && !onVercel))) {
      errors.push(`NEXT_PUBLIC_SUPABASE_URL is not your Supabase project's https address (Supabase → Project Settings → Data API). Fix it in ${where}, ${then}.`);
    }
  }

  // Publishable key: goes to every browser. A secret key here would leak.
  const publishable = value("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!publishable) missing("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  else if (isSecretKey(publishable)) {
    errors.push(
      `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a SECRET key, which would be sent to every browser. Put the publishable key there (it starts with sb_publishable_), and if this was ever deployed, make a new secret key in Supabase. Fix it in ${where}, ${then}.`,
    );
  } else if (!isPublishableKey(publishable)) {
    errors.push(`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY does not look like a Supabase publishable key (it starts with sb_publishable_). Fix it in ${where}, ${then}.`);
  }

  // Secret key: server only.
  const secret = value("SUPABASE_SECRET_KEY");
  if (!secret) missing("SUPABASE_SECRET_KEY");
  else if (secret === publishable || isPublishableKey(secret)) {
    errors.push(`SUPABASE_SECRET_KEY holds the publishable key, not the secret key (it starts with sb_secret_). Fix it in ${where}, ${then}.`);
  } else if (!isSecretKey(secret)) {
    errors.push(`SUPABASE_SECRET_KEY does not look like a Supabase secret key (it starts with sb_secret_). Fix it in ${where}, ${then}.`);
  }

  // Nothing secret may have a NEXT_PUBLIC_ name: those go to every browser.
  for (const [name, raw] of Object.entries(env)) {
    if (!name.startsWith("NEXT_PUBLIC_") || name === "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") continue;
    const v = (raw ?? "").trim();
    if (SECRET_WORDS.test(name) || (v && isSecretKey(v))) {
      errors.push(`${name} looks secret, but every NEXT_PUBLIC_ variable is sent to browsers. Remove it, or rename it without NEXT_PUBLIC_, in ${where}, ${then}.`);
    }
  }

  // SITE_URL: missing is allowed (the first Vercel build has no address yet). Wrong is not.
  const site = readSiteUrl(env.SITE_URL, onVercel);
  if (site.state === "missing") warnings.push(site.message);
  else if (site.state === "wrong") errors.push(site.error);
  else if (site.warning) {
    warnings.push("SITE_URL is not a public https address, so QR codes from it only work on this computer or Wi-Fi. Do not print cards for a real restaurant yet.");
  }

  return { errors, warnings };
}

/** One block of text for the build log or server log. */
export function envReport(check: EnvCheck): string {
  const lines: string[] = [];
  if (check.errors.length) lines.push("Environment variables need fixing:", ...check.errors.map((e) => `  ✗ ${e}`));
  if (check.warnings.length) lines.push("Environment variable warnings:", ...check.warnings.map((w) => `  ! ${w}`));
  return lines.join("\n");
}
