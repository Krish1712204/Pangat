// Reads SITE_URL: the site's own address. Table QR codes and the links in
// sign-up and password emails are built from it, and from nothing else.
// No imports, so Node's test runner can load it directly.
// Messages never repeat the value.

export type SiteUrl =
  /** Not set yet. The first Vercel build may have no address: QR codes and emails wait. */
  | { state: "missing"; message: string }
  /** Set, but unusable. The build stops. */
  | { state: "wrong"; error: string }
  | { state: "ok"; base: string; warning: string | null };

const NOT_PUBLIC = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^\[?::1\]?$/,
];

const fixWhere = (onVercel: boolean) =>
  onVercel ? "Fix it in Vercel → Settings → Environment Variables, then deploy again." : "Fix it in .env.local, then restart the app.";

/** onVercel: running on Vercel (the VERCEL variable is "1"), where only a public https address works. */
export function readSiteUrl(value: string | undefined, onVercel: boolean): SiteUrl {
  const raw = (value ?? "").trim();
  if (!raw) {
    return {
      state: "missing",
      message: onVercel
        ? "SITE_URL is not set yet, so table QR codes, printing and sign-up and password emails are turned off. Add this site's https address in Vercel → Settings → Environment Variables, then deploy again."
        : "SITE_URL is not set, so table QR codes, printing and sign-up and password emails are turned off. Add SITE_URL=http://localhost:3000 to .env.local, then restart the app.",
    };
  }

  const wrong = (problem: string): SiteUrl => ({ state: "wrong", error: `SITE_URL ${problem} ${fixWhere(onVercel)}` });

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return wrong("is not a web address. It should look like https://your-site.com.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return wrong(onVercel ? "must start with https://." : "must start with https:// (or http:// on your own computer).");
  }
  if (url.search || url.hash || url.username || url.password || raw.includes("?") || raw.includes("#")) {
    return wrong("must be only the site address, like https://your-site.com.");
  }
  if (url.pathname.replace(/\/+$/, "") !== "") {
    return wrong("must be only the site address, with nothing after it, like https://your-site.com.");
  }

  const local = NOT_PUBLIC.some((re) => re.test(url.hostname));
  if (onVercel && local) return wrong("points to a computer or home network, not to this site. Use this site's https address.");
  if (onVercel && url.protocol !== "https:") return wrong("must start with https:// on Vercel.");

  const base = url.origin;
  let warning: string | null = null;
  if (local) {
    warning = `These QR codes point to ${base}, which only works on your own computer or Wi-Fi. Guests' phones cannot open it. Do not print cards for a real restaurant yet: set SITE_URL to your real https address first.`;
  } else if (url.protocol !== "https:") {
    warning = `These QR codes point to ${base}, which is not https. Phones may warn guests that it is not safe. Set SITE_URL to your https address before printing cards.`;
  }
  return { state: "ok", base, warning };
}

/** SITE_URL as this server sees it now. */
export function currentSiteUrl(): SiteUrl {
  return readSiteUrl(process.env.SITE_URL, process.env.VERCEL === "1");
}

export function tableLink(base: string, qrToken: string): string {
  return `${base}/t/${qrToken}`;
}
