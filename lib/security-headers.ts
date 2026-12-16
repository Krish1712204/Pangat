// Security headers for every response, built when the app is built.
// No imports, so Node's test runner can load it directly.
//
// The Content Security Policy has no nonces: nonces need every page to be
// rendered per request, which does not work with this app's partial
// prerendering (Next.js guide: "Without Nonces"). So scripts may be inline,
// but only from our own site.
//
// What each feature needs:
// - Dish photos: our own /_next/image, a blob: preview while uploading, and
//   the Supabase address for the original files.
// - Live updates: https and wss to Supabase, from a Web Worker the Supabase
//   client builds from a blob: address.
// - Sound: made in the browser (Web Audio). Needs nothing here.
// - Printing: window.print and the page's own inline <style>.
// - Screen on: allowed for our own pages in Permissions-Policy.

export type HeaderOptions = {
  /** NEXT_PUBLIC_SUPABASE_URL. */
  supabaseUrl: string | undefined;
  /** next dev: React needs eval and the reload connection. Never on the live site. */
  dev: boolean;
  /** Served over https (Vercel): ask browsers to upgrade any http request. */
  https: boolean;
};

function supabaseOrigins(raw: string | undefined): { http: string; ws: string } | null {
  try {
    const url = new URL(raw ?? "");
    return { http: url.origin, ws: `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}` };
  } catch {
    return null;
  }
}

export function contentSecurityPolicy({ supabaseUrl, dev, https }: HeaderOptions): string {
  const supabase = supabaseOrigins(supabaseUrl);
  const rules: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", ...(supabase ? [supabase.http] : [])]],
    ["font-src", ["'self'"]],
    ["connect-src", ["'self'", ...(supabase ? [supabase.http, supabase.ws] : []), ...(dev ? ["ws:"] : [])]],
    ["worker-src", ["'self'", "blob:"]],
    ["media-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["frame-src", ["'none'"]],
    ["frame-ancestors", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["manifest-src", ["'self'"]],
  ];
  const policy = rules.map(([name, sources]) => `${name} ${sources.join(" ")}`);
  if (https && !dev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

export function securityHeaders(options: HeaderOptions): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    // Two years. No "preload" and no "includeSubDomains": both are very hard to
    // undo, and they would reach other subdomains once a custom domain is added.
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    // A table's link holds its QR token: never send it to another site.
    { key: "Referrer-Policy", value: "same-origin" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), hid=(), browsing-topics=(), screen-wake-lock=(self)",
    },
    // Test launch: ask search engines not to list any page.
    { key: "X-Robots-Tag", value: "noindex, nofollow" },
  ];
}
