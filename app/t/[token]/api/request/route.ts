import type { NextRequest } from "next/server";

import { guestCall, visitCookie, visitIsOver } from "@/lib/guest";
import { NOT_OUR_SITE, fromOurSite, guestJson, isHttps, readJson } from "@/lib/guest-http";
import { MESSAGES } from "@/lib/guest-status";

// "waiter": Call waiter. "pay": Pay at counter. Both through guest_request.
// "forget": the visit is over, start fresh (only allowed then).
export async function POST(request: NextRequest, ctx: RouteContext<"/t/[token]/api/request">) {
  if (!fromOurSite(request)) return guestJson(NOT_OUR_SITE, 403);
  const { token } = await ctx.params;
  const body = (await readJson(request)) as { kind?: unknown } | null;
  const kind = body?.kind;
  const cookie = visitCookie(token, isHttps(request));
  const sessionId = request.cookies.get(cookie.name)?.value;

  if (kind === "forget") {
    if (!(await visitIsOver(token, sessionId))) {
      return guestJson({ message: "Your visit is still open." }, 409);
    }
    const response = guestJson({ ok: true });
    response.cookies.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
    return response;
  }

  if (kind !== "waiter" && kind !== "pay") return guestJson({ message: "Unknown request." }, 400);
  const result = await guestCall(token, sessionId, kind);
  if (!result.ok && "badQr" in result) return guestJson({ message: MESSAGES.badQr }, 404);
  return guestJson(result, result.ok ? 200 : 409);
}
