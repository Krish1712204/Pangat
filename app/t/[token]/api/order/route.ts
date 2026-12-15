import type { NextRequest } from "next/server";

import { placeGuestOrder, visitCookie } from "@/lib/guest";
import { NOT_OUR_SITE, fromOurSite, guestJson, isHttps, readJson } from "@/lib/guest-http";
import { MESSAGES } from "@/lib/guest-status";

// Place an order. The phone sends dish and option ids, amounts, a note,
// its request_id and the total it showed. Prices come from the database.
export async function POST(request: NextRequest, ctx: RouteContext<"/t/[token]/api/order">) {
  if (!fromOurSite(request)) return guestJson(NOT_OUR_SITE, 403);
  const { token } = await ctx.params;

  const result = await placeGuestOrder(token, await readJson(request));
  if (result.kind === "bad_qr") return guestJson({ message: MESSAGES.badQr }, 404);
  if (result.kind === "invalid") return guestJson({ message: result.message }, 400);
  // 503: we do not know if it was placed. The phone keeps the request_id.
  if (result.kind === "unknown") return guestJson({ message: "We could not reach our kitchen system." }, 503);

  const response = guestJson(result.answer);
  if (result.sessionId) {
    const cookie = visitCookie(token, isHttps(request));
    response.cookies.set(cookie.name, result.sessionId, cookie.options);
  }
  return response;
}
