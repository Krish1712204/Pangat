import type { Metadata } from "next";
import Link from "next/link";

import { requireStaff } from "@/lib/auth/session";
import { homeFor } from "@/lib/roles";
import { primaryButtonClass } from "@/components/ui";

export const metadata: Metadata = { title: "No access · Pangat" };

export default async function NoAccessPage() {
  const ctx = await requireStaff();
  return (
    <>
      <h1 className="text-3xl">You don&apos;t have access to this screen</h1>
      <p className="mt-2 text-mute">
        Ask your restaurant owner if you need it.
      </p>
      <Link href={homeFor(ctx.role)} className={`${primaryButtonClass} mt-6`}>
        Go to my screens
      </Link>
    </>
  );
}
