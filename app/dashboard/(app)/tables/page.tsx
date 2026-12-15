import type { Metadata } from "next";

import { requireStaff } from "@/lib/auth/session";
import { rolesFor } from "@/lib/roles";
import { loadTables } from "@/lib/tables";

import { LoadError } from "../menu/load-error";
import { TablesScreen } from "./tables-screen";

export const metadata: Metadata = { title: "Tables · Pangat" };

// Owner only. Every action checks this again on the server (actions.ts).
export default async function TablesPage() {
  const ctx = await requireStaff(rolesFor("tables"));
  const result = await loadTables(ctx);

  return (
    <>
      <h1 className="text-3xl">Tables and QR codes</h1>
      {result.ok ? <TablesScreen data={result.data} /> : <LoadError message={result.error} />}
    </>
  );
}
