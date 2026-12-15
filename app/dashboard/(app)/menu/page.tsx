import type { Metadata } from "next";

import { requireStaff } from "@/lib/auth/session";
import { rolesFor } from "@/lib/roles";

import { ComingSoon } from "../coming-soon";

export const metadata: Metadata = { title: "Menu · Pangat" };

export default async function MenuPage() {
  await requireStaff(rolesFor("menu"));
  return <ComingSoon title="Menu" about="Add dishes, set prices and mark dishes sold out. Changes show on the guest's phone at once." />;
}
