import type { Metadata } from "next";
import Link from "next/link";

import { QrSvg } from "@/components/qr-svg";
import { Notice, secondaryButtonClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth/session";
import { isUuid } from "@/lib/dish-input";
import { rolesFor } from "@/lib/roles";
import { loadTables, type TableView } from "@/lib/tables";

import { LoadError } from "../../menu/load-error";
import { PrintButton } from "@/components/print-button";

export const metadata: Metadata = { title: "Print table cards" };

// A4, 4 cards per page (2 by 2). Each group of 4 is its own page, so a card
// is never split. The dashboard header, menus and buttons hide when printing
// (print:hidden). The QR is 64 mm wide with its white border, so the code
// itself is over 5 cm wide.

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export default async function PrintTablesPage({ searchParams }: PageProps<"/dashboard/tables/print">) {
  const ctx = await requireStaff(rolesFor("tables"));
  const { t } = await searchParams;

  // The chosen tables, from the address bar. Only a filter: loadTables still
  // reads this owner's restaurant only.
  const raw = (Array.isArray(t) ? t.join(",") : (t ?? "")).split(",").filter(Boolean);
  const chosen = t === undefined ? undefined : raw.filter(isUuid).slice(0, 200);
  const result = chosen?.length === 0 ? null : await loadTables(ctx, chosen);

  const back = (
    <Link href="/dashboard/tables" className={secondaryButtonClass}>
      Back to tables
    </Link>
  );

  if (result === null) {
    return (
      <>
        <h1 className="text-3xl">Print table cards</h1>
        <div className="mt-4 grid justify-items-start gap-3">
          <Notice tone="info">No tables were chosen. Go back and tick the tables you want to print.</Notice>
          {back}
        </div>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <h1 className="text-3xl">Print table cards</h1>
        <LoadError message={result.error} />
      </>
    );
  }

  const { tables, siteError, siteWarning } = result.data;
  const printable = tables.filter((table): table is TableView & { qr: NonNullable<TableView["qr"]> } => table.qr !== null);

  return (
    <>
      {/* This page's paper: A4, 4 cards per page. */}
      <style>{"@media print { @page { size: A4 portrait; margin: 10mm; } }"}</style>
      <div className="print:hidden">
        <h1 className="text-3xl">Print table cards</h1>
        <p className="mt-1 text-mute">
          {printable.length === 1 ? "1 card" : `${printable.length} cards`}, 4 on each A4 page. In the print window,
          choose A4 and 100% size (not &ldquo;fit to page&rdquo;). Cut along the red border.
        </p>
        {siteError ? (
          <div className="mt-4">
            <Notice tone="error">{siteError}</Notice>
          </div>
        ) : null}
        {siteWarning ? (
          <div role="alert" className="mt-4 rounded-2xl bg-haldi px-4 py-3 text-[#2b0c18]">
            <p className="font-bold">Test codes only</p>
            <p>{siteWarning}</p>
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3">
          {printable.length ? <PrintButton /> : null}
          {back}
        </div>
        {!printable.length && !siteError ? (
          <div className="mt-4">
            <Notice tone="info">
              {chosen ? "The chosen tables were not found. They may have been deleted." : "You have no tables yet. Add them first."}
            </Notice>
          </div>
        ) : null}
      </div>

      {chunks(printable, 4).map((sheet, index) => (
        <section
          key={index}
          aria-label={`Page ${index + 1}`}
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 print:mt-0 print:h-[270mm] print:break-after-page print:break-inside-avoid print:grid-cols-2 print:grid-rows-2 print:gap-[6mm] print:last:break-after-auto"
        >
          {sheet.map((table) => (
            <article
              key={table.id}
              className="flex break-inside-avoid flex-col items-center justify-center gap-3 rounded-[18px] border-[6px] border-[#741338] bg-white p-5 text-center text-[#2b0c18] print:gap-[3mm] print:rounded-[5mm] print:border-[1.5mm] print:p-[5mm]"
            >
              <p className="font-display text-2xl leading-tight font-bold break-words text-[#8a1742] print:text-[18pt]">
                {ctx.restaurantName}
              </p>
              <p className="font-display text-4xl leading-tight font-bold break-words print:text-[30pt]">{table.label}</p>
              <QrSvg qr={table.qr} label={`QR code for ${table.label}`} className="w-full max-w-[240px] print:w-[64mm] print:max-w-none" />
              <p className="text-lg font-medium print:text-[13pt]">Scan to see the menu and order</p>
            </article>
          ))}
        </section>
      ))}
    </>
  );
}
