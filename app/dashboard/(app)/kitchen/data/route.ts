import { NextResponse } from "next/server";

import { getStaffContext } from "@/lib/auth/session";
import { loadKitchen } from "@/lib/kitchen";
import { rolesFor } from "@/lib/roles";

// Fresh kitchen data for the screen. Live updates only say "something
// changed"; the screen then loads from here. The role is checked here.
export async function GET() {
  const ctx = await getStaffContext();
  const headers = { "Cache-Control": "no-store, max-age=0" };
  if (!ctx) return NextResponse.json({ error: "You were signed out. Please sign in again." }, { status: 401, headers });
  if (!rolesFor("kitchen").includes(ctx.role)) {
    return NextResponse.json({ error: "Only the owner, counter and kitchen staff can see this." }, { status: 403, headers });
  }
  const result = await loadKitchen(ctx);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 503, headers });
  return NextResponse.json(result.data, { headers });
}
