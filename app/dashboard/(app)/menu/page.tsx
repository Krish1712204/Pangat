import type { Metadata } from "next";

import { requireStaff } from "@/lib/auth/session";
import { loadMenu } from "@/lib/menu";
import { rolesFor } from "@/lib/roles";

import { LoadError } from "./load-error";
import { MenuScreen } from "./menu-screen";

export const metadata: Metadata = { title: "Menu · Pangat" };

// Owner: edits everything. Counter and kitchen: see the menu and switch
// dishes between Available and Sold out. Every action checks this again
// on the server (see actions.ts).
export default async function MenuPage() {
  const ctx = await requireStaff(rolesFor("menu"));
  const result = await loadMenu(ctx);

  return (
    <>
      <h1 className="text-3xl">Menu</h1>
      {result.ok ? (
        <MenuScreen data={result.data} isOwner={ctx.role === "owner"} />
      ) : (
        <LoadError message={result.error} />
      )}
    </>
  );
}
