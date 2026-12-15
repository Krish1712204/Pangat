import { redirect } from "next/navigation";

import { requireStaff } from "@/lib/auth/session";
import { homeFor } from "@/lib/roles";

// Sends each person to their first screen: no restaurant -> setup,
// owner/counter -> Counter, kitchen -> Kitchen.
export default async function DashboardHome() {
  const ctx = await requireStaff();
  redirect(homeFor(ctx.role));
}
