import type { Metadata } from "next";

import { requireStaff } from "@/lib/auth/session";
import { loadCounter } from "@/lib/counter";
import { rolesFor } from "@/lib/roles";

import { LoadError } from "../menu/load-error";
import { CounterScreen } from "./counter-screen";

export const metadata: Metadata = { title: "Counter" };

// Owner and counter staff. Every action and the data route check this again.
export default async function CounterPage() {
  const ctx = await requireStaff(rolesFor("counter"));
  const result = await loadCounter(ctx);
  if (!result.ok) {
    return (
      <>
        <h1 className="text-3xl">Counter</h1>
        <LoadError message={result.error} />
      </>
    );
  }
  return <CounterScreen initial={result.data} />;
}
