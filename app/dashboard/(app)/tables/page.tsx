import type { Metadata } from "next";

import { requireStaff } from "@/lib/auth/session";
import { rolesFor } from "@/lib/roles";

import { ComingSoon } from "../coming-soon";

export const metadata: Metadata = { title: "Tables · Pangat" };

export default async function TablesPage() {
  await requireStaff(rolesFor("tables"));
  return <ComingSoon title="Tables" about="Add your tables and print a QR code for each one." />;
}
