import type { Metadata } from "next";

import { requireStaff } from "@/lib/auth/session";
import { rolesFor } from "@/lib/roles";

import { ComingSoon } from "../coming-soon";

export const metadata: Metadata = { title: "Kitchen · Pangat" };

export default async function KitchenPage() {
  await requireStaff(rolesFor("kitchen"));
  return <ComingSoon title="Kitchen" about="Kitchen tickets for each station, moved from New to Cooking to Ready to Served." />;
}
