import type { Metadata } from "next";

import { requireStaff } from "@/lib/auth/session";
import { rolesFor } from "@/lib/roles";

import { ComingSoon } from "../coming-soon";

export const metadata: Metadata = { title: "Counter · Pangat" };

export default async function CounterPage() {
  await requireStaff(rolesFor("counter"));
  return <ComingSoon title="Counter" about="Approve orders when the guest's code matches, see every table and take payment." />;
}
