import type { Metadata } from "next";

import { requireStaff } from "@/lib/auth/session";
import { loadKitchen } from "@/lib/kitchen";
import { rolesFor } from "@/lib/roles";

import { LoadError } from "../menu/load-error";
import { KitchenScreen } from "./kitchen-screen";

export const metadata: Metadata = { title: "Kitchen" };

// Owner, counter and kitchen staff. The action and the data route check this again.
export default async function KitchenPage() {
  const ctx = await requireStaff(rolesFor("kitchen"));
  const result = await loadKitchen(ctx);
  if (!result.ok) {
    return (
      <>
        <h1 className="text-3xl">Kitchen</h1>
        <LoadError message={result.error} />
      </>
    );
  }
  return <KitchenScreen initial={result.data} />;
}
