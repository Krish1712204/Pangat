import type { NextRequest } from "next/server";

import { getGuestStatus, visitCookie } from "@/lib/guest";
import { guestJson, isHttps } from "@/lib/guest-http";
import { MESSAGES } from "@/lib/guest-status";

// This phone's orders and bill. Only for the visit in its cookie, and only
// if that visit belongs to this token's table.
export async function GET(request: NextRequest, ctx: RouteContext<"/t/[token]/api/status">) {
  const { token } = await ctx.params;
  const cookie = visitCookie(token, isHttps(request));
  const result = await getGuestStatus(token, request.cookies.get(cookie.name)?.value);
  if (result.kind === "bad_qr") return guestJson({ message: MESSAGES.badQr }, 404);
  if (result.kind === "error") return guestJson({ message: "Could not check your order." }, 503);
  return guestJson(result.value);
}
