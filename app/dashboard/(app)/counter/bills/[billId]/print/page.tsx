import type { Metadata } from "next";
import Link from "next/link";

import { BillView } from "@/components/bill-view";
import { PrintButton } from "@/components/print-button";
import { Notice, secondaryButtonClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth/session";
import { loadPrintBill } from "@/lib/counter";
import { METHOD_LABEL } from "@/lib/counter-logic";
import { formatIstDateTime } from "@/lib/india-time";
import { rolesFor } from "@/lib/roles";

import { LoadError } from "../../../../menu/load-error";

export const metadata: Metadata = { title: "Print bill" };

// A paid bill, exactly as saved: every amount, the restaurant's name,
// address and GSTIN, the table and the discount come from the bills row.
// Nothing is calculated again. Dish lines are the saved order copies.
export default async function PrintBillPage({ params, searchParams }: PageProps<"/dashboard/counter/bills/[billId]/print">) {
  const ctx = await requireStaff(rolesFor("counter"));
  const { billId } = await params;
  const { paper } = await searchParams;
  const a4 = paper === "a4";
  const bill = await loadPrintBill(ctx, billId);

  const controls = (
    <div className="flex flex-wrap gap-2 print:hidden">
      <Link href="/dashboard/counter" className={secondaryButtonClass}>
        Back to counter
      </Link>
      <Link href={`?paper=80`} aria-current={!a4 ? "page" : undefined} className={`${secondaryButtonClass} aria-[current=page]:border-pri aria-[current=page]:font-bold`}>
        Receipt (80 mm)
      </Link>
      <Link href={`?paper=a4`} aria-current={a4 ? "page" : undefined} className={`${secondaryButtonClass} aria-[current=page]:border-pri aria-[current=page]:font-bold`}>
        A4
      </Link>
      {bill && bill !== "error" ? <PrintButton /> : null}
    </div>
  );

  if (bill === "error") {
    return (
      <>
        {controls}
        <LoadError message="Could not load this bill. Check your internet and try again." />
      </>
    );
  }
  if (!bill) {
    return (
      <>
        {controls}
        <div className="mt-4">
          <Notice tone="error">This bill was not found.</Notice>
        </div>
      </>
    );
  }

  return (
    <>
      {/* The paper size for this print only. */}
      <style>{`@media print { @page { size: ${a4 ? "A4 portrait; margin: 15mm" : "80mm auto; margin: 3mm 4mm"}; } }`}</style>
      {controls}
      <p className="mt-2 text-sm text-mute print:hidden">
        {a4 ? "A4 page." : "For an 80 mm receipt printer. In the print window, choose the receipt printer and 100% size."}
      </p>

      <article
        className={`mx-auto mt-4 bg-white text-[#2b0c18] print:mt-0 ${
          a4 ? "max-w-[170mm] rounded-2xl border border-line p-8 text-base print:border-0 print:p-0" : "w-[72mm] max-w-full border border-line p-3 text-[13px] leading-snug print:border-0 print:p-0"
        }`}
      >
        <header className="text-center">
          <h1 className={a4 ? "text-3xl" : "text-xl"}>{bill.restaurantName}</h1>
          {bill.restaurantAddress ? <p className="whitespace-pre-line">{bill.restaurantAddress}</p> : null}
          {bill.restaurantGstin ? <p>GSTIN: {bill.restaurantGstin}</p> : null}
          <p className="mt-1 font-bold">{bill.gstRate > 0 && bill.restaurantGstin ? "Tax invoice" : "Bill"}</p>
        </header>

        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 border-y border-dashed border-[#2b0c18]/50 py-1.5">
          <dt>Invoice</dt>
          <dd className="text-right font-bold">{bill.invoiceNo}</dd>
          <dt>Date</dt>
          <dd className="text-right">{formatIstDateTime(new Date(bill.createdAt))}</dd>
          <dt>Table</dt>
          <dd className="text-right">{bill.tableLabel}</dd>
        </dl>

        <div className="mt-1.5 [&_.text-mute]:text-[#2b0c18]/70 [&_small]:text-[0.9em]">
          <BillView bill={bill} />
        </div>

        <p className="mt-2 border-t border-dashed border-[#2b0c18]/50 pt-1.5 text-center">
          Paid by {METHOD_LABEL[bill.method] ?? bill.method}
        </p>
        <p className="mt-1 text-center">Thank you!</p>
      </article>
    </>
  );
}
