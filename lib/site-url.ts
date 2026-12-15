// Reads SITE_URL: the address guests' phones open from a table QR.
// No imports, so Node's test runner can load it directly.

export type SiteUrl =
  | { ok: true; base: string; warning: string | null }
  | { ok: false; error: string };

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

export function readSiteUrl(value: string | undefined): SiteUrl {
  const raw = (value ?? "").trim();
  if (!raw) {
    return { ok: false, error: "SITE_URL is not set. Add it to .env.local (http://localhost:3000 on your computer), then restart the app." };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: `SITE_URL "${raw}" is not a web address. It should look like https://your-site.com` };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, error: "SITE_URL must start with https:// or http://" };
  }
  if (url.search || url.hash || url.username || url.password) {
    return { ok: false, error: "SITE_URL must be only the site address, like https://your-site.com" };
  }

  const base = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  const local = NOT_PUBLIC.some((re) => re.test(url.hostname));
  let warning: string | null = null;
  if (local) {
    warning = `These QR codes point to ${base}, which only works on your own computer or Wi-Fi. Guests' phones cannot open it. Do not print cards for a real restaurant yet: set SITE_URL to your real https address first.`;
  } else if (url.protocol !== "https:") {
    warning = `These QR codes point to ${base}, which is not https. Phones may warn guests that it is not safe. Set SITE_URL to your https address before printing cards.`;
  }
  return { ok: true, base, warning };
}

export function tableLink(base: string, qrToken: string): string {
  return `${base}/t/${qrToken}`;
}
