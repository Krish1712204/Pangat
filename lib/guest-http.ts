import "server-only";

import { NextResponse, type NextRequest } from "next/server";

import { sameSiteRequest } from "@/lib/guest-status";

// Every guest API answer: never cached, never listed by search engines.
const HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
};

export function guestJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: HEADERS });
}

/** Guest POSTs must be JSON from our own pages. */
export function fromOurSite(request: NextRequest): boolean {
  return sameSiteRequest({
    origin: request.headers.get("origin"),
    host: request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    secFetchSite: request.headers.get("sec-fetch-site"),
    contentType: request.headers.get("content-type"),
  });
}

/** Reads a small JSON body. Anything big or broken gives null. */
export async function readJson(request: NextRequest): Promise<unknown> {
  const text = await request.text();
  if (text.length > 20_000) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The visit cookie is "secure" when the site is on https. */
export function isHttps(request: NextRequest): boolean {
  const forwarded = request.headers.get("x-forwarded-proto");
  return (forwarded ?? request.nextUrl.protocol.replace(":", "")) === "https";
}

export const NOT_OUR_SITE = { message: "This request did not come from our menu page." };
