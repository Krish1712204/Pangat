import type { Metadata } from "next";
import Link from "next/link";

import { AutoPrint } from "@/components/auto-print";
import { PrintButton } from "@/components/print-button";
import { Notice, secondaryButtonClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth/session";
import { formatIstDateTime } from "@/lib/india-time";
import { loadPrintKot } from "@/lib/kitchen";
import { rolesFor } from "@/lib/roles";

import { LoadError } from "../../../../menu/load-error";

export const metadata: Metadata = { title: "Print KOT" };

// One kitchen ticket for an 80 mm printer: large text, never a price.
// The print window opens by itself.
export default async function PrintKotPage({ params }: PageProps<"/dashboard/kitchen/kots/[kotId]/print">) {
  const ctx = await requireStaff(rolesFor("kitchen"));
  const { kotId } = await params;
  const kot = await loadPrintKot(ctx, kotId);

  const controls = (
    <div className="flex flex-wrap gap-2 print:hidden">
      <Link href="/dashboard/kitchen" className={secondaryButtonClass}>
        Back to kitchen
      </Link>
      {kot && kot !== "error" ? <PrintButton /> : null}
    </div>
  );

  if (kot === "error") {
    return (
      <>
        {controls}
        <LoadError message="Could not load this ticket. Check your internet and try again." />
      </>
    );
  }
  if (!kot) {
    return (
      <>
        {controls}
        <div className="mt-4">
          <Notice tone="error">This ticket was not found.</Notice>
        </div>
      </>
    );
  }

  return (
    <>
      <style>{"@media print { @page { size: 80mm auto; margin: 3mm 4mm; } }"}</style>
      <AutoPrint />
      {controls}
      <p className="mt-2 text-sm text-mute print:hidden">For an 80 mm receipt printer. In the print window, choose the receipt printer and 100% size.</p>

      <article className="mx-auto mt-4 w-[72mm] max-w-full border border-line bg-white p-3 text-[#2b0c18] print:mt-0 print:border-0 print:p-0">
        <header className="border-b-2 border-dashed border-[#2b0c18] pb-2 text-center">
          <p className="text-xl font-bold">KOT {kot.kotNo}</p>
          <h1 className="text-[34px] leading-none">{kot.tableLabel}</h1>
          <p className="mt-1 text-lg font-bold">{kot.stationName}</p>
          <p className="text-base">
            Order {kot.orderNo}, {formatIstDateTime(new Date(kot.orderedAt))}
          </p>
        </header>

        <ul className="grid gap-2 py-2">
          {kot.lines.map((l, i) => (
            <li key={i} className="text-[22px] leading-tight font-bold">
              {l.qty} × {l.name}
              {l.options ? <span className="block text-lg font-normal">{l.options}</span> : null}
            </li>
          ))}
        </ul>

        {kot.note ? (
          <div className="border-4 border-[#2b0c18] px-2 py-1.5">
            <span className="block text-base font-bold tracking-wider uppercase">Note</span>
            <span className="text-xl font-bold">{kot.note}</span>
          </div>
        ) : null}
      </article>
    </>
  );
}
