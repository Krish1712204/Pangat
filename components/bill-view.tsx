import { formatRupees } from "@/lib/money";

// The bill as the demo shows it, for the guest's phone and the counter.
// Amounts come from calc_bill, staff_bill or the saved bill: never added up here.
export type BillLike = {
  lines: { name: string; options: string; qty: number; totalPaise: number }[];
  subtotalPaise: number;
  discountPaise: number;
  discountPercent: number;
  gstRate: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
};

/** Rs with 2 decimals, for bill lines like the demo: Rs 1,250.00 */
export function rupees2(paise: number): string {
  const sign = paise < 0 ? "−" : "";
  const p = Math.abs(paise);
  return `${sign}₹${Math.trunc(p / 100).toLocaleString("en-IN")}.${String(p % 100).padStart(2, "0")}`;
}

export function BillView({ bill }: { bill: BillLike }) {
  const half = bill.gstRate / 2;
  return (
    <div>
      {bill.lines.map((line, index) => (
        <div key={index} className="flex justify-between gap-3 py-1">
          <span>
            {line.qty} × {line.name}
            {line.options ? <small className="block text-[13px] text-mute">{line.options}</small> : null}
          </span>
          <span className="whitespace-nowrap tabular-nums">{formatRupees(line.totalPaise)}</span>
        </div>
      ))}
      <div className="mt-1.5 flex justify-between gap-3 border-t border-line py-1">
        <span>Subtotal</span>
        <span className="tabular-nums">{rupees2(bill.subtotalPaise)}</span>
      </div>
      {bill.discountPaise ? (
        <div className="flex justify-between gap-3 py-1">
          <span>Discount {bill.discountPercent}%</span>
          <span className="tabular-nums">{rupees2(-bill.discountPaise)}</span>
        </div>
      ) : null}
      {bill.gstRate > 0 ? (
        <>
          <div className="flex justify-between gap-3 py-1">
            <span>CGST {half}%</span>
            <span className="tabular-nums">{rupees2(bill.cgstPaise)}</span>
          </div>
          <div className="flex justify-between gap-3 py-1">
            <span>SGST {half}%</span>
            <span className="tabular-nums">{rupees2(bill.sgstPaise)}</span>
          </div>
        </>
      ) : null}
      {bill.roundOffPaise ? (
        <div className="flex justify-between gap-3 py-1">
          <span>Round off</span>
          <span className="tabular-nums">
            {bill.roundOffPaise > 0 ? "+" : ""}
            {rupees2(bill.roundOffPaise)}
          </span>
        </div>
      ) : null}
      <div className="mt-1.5 flex justify-between gap-3 border-t-2 border-ink pt-2 text-xl font-bold">
        <span>Total</span>
        <span className="tabular-nums">{formatRupees(bill.totalPaise)}</span>
      </div>
    </div>
  );
}

