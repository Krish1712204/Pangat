import { NextResponse, type NextRequest } from "next/server";

import { getStaffContext } from "@/lib/auth/session";
import { loadCounter } from "@/lib/counter";

// Fresh counter data for the screen. Live updates only say "something
// changed"; the screen then loads from here. The role is checked here.
export async function GET(request: NextRequest) {
  const ctx = await getStaffContext();
  const headers = { "Cache-Control": "no-store, max-age=0" };
  if (!ctx) return NextResponse.json({ error: "You were signed out. Please sign in again." }, { status: 401, headers });
  if (ctx.role !== "owner" && ctx.role !== "counter") {
    return NextResponse.json({ error: "Only the owner and counter staff can see this." }, { status: 403, headers });
  }
  const result = await loadCounter(ctx, request.nextUrl.searchParams.get("session"));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 503, headers });
  return NextResponse.json(result.data, { headers });
}
