import "server-only";

import type { StaffContext } from "@/lib/auth/session";
import { foodTotal, tableState, unservedTickets, type FloorOrder } from "@/lib/counter-logic";
import type { CounterData, CounterLine, SelectedBill, WaitingOrder } from "@/lib/counter-types";
import { isUuid } from "@/lib/guest-cart";
import { istDayRange } from "@/lib/india-time";
import { menuDbMessage } from "@/lib/menu-errors";
import { createClient } from "@/lib/supabase/server";

// Counter data, read with the signed-in person's OWN client: the security
// rules apply. The restaurant id comes from their staff record, and every
// query filters on it too. staff_bill is called only for the selected
// table. A paid bill's amounts always come from the bills table.

type Supabase = Awaited<ReturnType<typeof createClient>>;

type ItemRow = { name: string; options_text: string; qty: number; unit_paise: number };
type OrderRow = {
  id: string;
  order_no: number;
  code: string;
  status: "waiting" | "approved" | "rejected";
  note: string;
  created_at: string;
  session_id: string;
  order_items: ItemRow[];
  kots: { status: "new" | "cooking" | "ready" | "served" }[];
};
type BillRow = {
  id: string;
  session_id: string;
  invoice_no: string;
  subtotal_paise: number;
  discount_paise: number;
  discount_percent: number;
  gst_rate: number | string;
  cgst_paise: number;
  sgst_paise: number;
  round_off_paise: number;
  total_paise: number;
  method: string;
};

const BILL_COLUMNS =
  "id, session_id, invoice_no, subtotal_paise, discount_paise, discount_percent, gst_rate, cgst_paise, sgst_paise, round_off_paise, total_paise, method";

/** Approved dishes, grouped by name, options and price, like the guest bill. */
export function billLines(orders: { status: string; order_items: ItemRow[] }[]) {
  const grouped = new Map<string, CounterLine & { totalPaise: number }>();
  for (const order of orders.filter((o) => o.status === "approved")) {
    for (const item of order.order_items) {
      const key = `${item.name}\n${item.options_text}\n${item.unit_paise}`;
      const line = grouped.get(key) ?? { name: item.name, options: item.options_text, qty: 0, totalPaise: 0 };
      line.qty += item.qty;
      line.totalPaise += item.qty * item.unit_paise;
      grouped.set(key, line);
    }
  }
  return [...grouped.values()];
}

async function loadSelected(supabase: Supabase, sessionId: string, orders: OrderRow[]): Promise<SelectedBill | null> {
  const lines = billLines(orders);
  const saved = await supabase.from("bills").select(BILL_COLUMNS).eq("session_id", sessionId).maybeSingle();
  if (saved.error) throw saved.error;

  if (saved.data) {
    const b = saved.data as BillRow;
    return {
      sessionId,
      lines,
      subtotalPaise: b.subtotal_paise,
      discountPaise: b.discount_paise,
      discountPercent: b.discount_percent,
      gstRate: Number(b.gst_rate),
      cgstPaise: b.cgst_paise,
      sgstPaise: b.sgst_paise,
      roundOffPaise: b.round_off_paise,
      totalPaise: b.total_paise,
      paid: { billId: b.id, invoiceNo: b.invoice_no, method: b.method },
    };
  }

  const [calc, session] = await Promise.all([
    supabase.rpc("staff_bill", { p_session: sessionId }).single(),
    supabase.from("table_sessions").select("discount_percent").eq("id", sessionId).single(),
  ]);
  if (calc.error) throw calc.error;
  if (session.error) throw session.error;
  const c = calc.data as { subtotal: number; discount: number; gst_rate: number | string; cgst: number; sgst: number; round_off: number; total: number };
  return {
    sessionId,
    lines,
    subtotalPaise: c.subtotal,
    discountPaise: c.discount,
    discountPercent: (session.data as { discount_percent: number }).discount_percent,
    gstRate: Number(c.gst_rate),
    cgstPaise: c.cgst,
    sgstPaise: c.sgst,
    roundOffPaise: c.round_off,
    totalPaise: c.total,
    paid: null,
  };
}

export async function loadCounter(
  ctx: StaffContext,
  selectedSession?: string | null,
): Promise<{ ok: true; data: CounterData } | { ok: false; error: string }> {
  try {
    const supabase = await createClient();
    const { start, end } = istDayRange(new Date());
    const r = ctx.restaurantId;

    const [restaurant, tables, sessions, today] = await Promise.all([
      supabase.from("restaurants").select("name, gst_rate, gstin").eq("id", r).single(),
      supabase.from("dining_tables").select("id, label, qr_token").eq("restaurant_id", r),
      supabase
        .from("table_sessions")
        .select("id, table_id, waiter_called, pay_requested, bills(id)")
        .eq("restaurant_id", r)
        .eq("status", "open"),
      supabase
        .from("bills")
        .select("id, invoice_no, table_label, total_paise, method, created_at")
        .eq("restaurant_id", r)
        .gte("created_at", start.toISOString())
        .lt("created_at", end.toISOString())
        .order("created_at", { ascending: false }),
    ]);
    for (const result of [restaurant, tables, sessions, today]) if (result.error) throw result.error;

    type SessionRow = { id: string; table_id: string; waiter_called: boolean; pay_requested: boolean; bills: { id: string } | { id: string }[] | null };
    const open = (sessions.data ?? []) as unknown as SessionRow[];
    const billId = (s: SessionRow) => (Array.isArray(s.bills) ? (s.bills[0]?.id ?? null) : (s.bills?.id ?? null));

    let orders: OrderRow[] = [];
    if (open.length) {
      const result = await supabase
        .from("orders")
        .select("id, order_no, code, status, note, created_at, session_id, order_items(name, options_text, qty, unit_paise), kots(status)")
        .eq("restaurant_id", r)
        .in("session_id", open.map((s) => s.id))
        .order("created_at", { ascending: true });
      if (result.error) throw result.error;
      orders = (result.data ?? []) as unknown as OrderRow[];
    }

    const tableRows = ((tables.data ?? []) as { id: string; label: string; qr_token: string }[]).sort((a, b) =>
      a.label.localeCompare(b.label, "en", { numeric: true, sensitivity: "base" }),
    );
    const sessionByTable = new Map(open.map((s) => [s.table_id, s]));
    const labelById = new Map(tableRows.map((t) => [t.id, t.label]));
    const toFloor = (o: OrderRow): FloorOrder => ({
      status: o.status,
      kots: o.kots.map((k) => k.status),
      items: o.order_items.map((i) => ({ qty: i.qty, unitPaise: i.unit_paise })),
    });

    const waiting: WaitingOrder[] = orders
      .filter((o) => o.status === "waiting")
      .map((o) => {
        const tableId = open.find((s) => s.id === o.session_id)?.table_id ?? "";
        return {
          id: o.id,
          no: o.order_no,
          code: o.code,
          tableId,
          tableLabel: labelById.get(tableId) ?? "",
          createdAt: o.created_at,
          note: o.note,
          lines: o.order_items.map((i) => ({ name: i.name, options: i.options_text, qty: i.qty })),
        };
      });

    const todayRows = (today.data ?? []) as { id: string; invoice_no: string; table_label: string; total_paise: number; method: string; created_at: string }[];
    const restaurantRow = restaurant.data as { name: string; gst_rate: number | string; gstin: string };

    let selected: SelectedBill | null = null;
    const chosen = isUuid(selectedSession) ? open.find((s) => s.id === selectedSession) : undefined;
    if (chosen) selected = await loadSelected(supabase, chosen.id, orders.filter((o) => o.session_id === chosen.id));

    return {
      ok: true,
      data: {
        restaurantId: r,
        serverNow: Date.now(),
        restaurantName: restaurantRow.name,
        gstRate: Number(restaurantRow.gst_rate),
        gstin: restaurantRow.gstin,
        isOwner: ctx.role === "owner",
        waiting,
        tables: tableRows.map((t) => {
          const session = sessionByTable.get(t.id) ?? null;
          const own = session ? orders.filter((o) => o.session_id === session.id).map(toFloor) : [];
          return {
            id: t.id,
            label: t.label,
            token: t.qr_token,
            sessionId: session?.id ?? null,
            state: tableState(session ? { payRequested: session.pay_requested, hasBill: billId(session) !== null, orders: own } : null),
            waiterCalled: session?.waiter_called ?? false,
            hasWaiting: own.some((o) => o.status === "waiting"),
            foodPaise: foodTotal(own),
            paidBillId: session ? billId(session) : null,
            unservedTickets: unservedTickets(own),
          };
        }),
        todayBills: todayRows.map((b) => ({
          id: b.id,
          invoiceNo: b.invoice_no,
          tableLabel: b.table_label,
          totalPaise: b.total_paise,
          method: b.method,
          createdAt: b.created_at,
        })),
        sales:
          ctx.role === "owner"
            ? { totalPaise: todayRows.reduce((sum, b) => sum + b.total_paise, 0), count: todayRows.length }
            : null,
        selected,
      },
    };
  } catch (error) {
    menuDbMessage(error as { code?: string }, "load counter");
    return { ok: false, error: "Could not load the counter. Check your internet and try again." };
  }
}

export type PrintBill = {
  restaurantName: string;
  restaurantAddress: string;
  restaurantGstin: string;
  tableLabel: string;
  invoiceNo: string;
  createdAt: string;
  method: string;
  lines: (CounterLine & { totalPaise: number })[];
} & Omit<SelectedBill, "sessionId" | "lines" | "paid">;

/** A paid bill exactly as saved: amounts and restaurant details from the bills table. */
export async function loadPrintBill(ctx: StaffContext, billId: string): Promise<PrintBill | null | "error"> {
  if (!isUuid(billId)) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("bills")
      .select(`${BILL_COLUMNS}, restaurant_name, restaurant_address, restaurant_gstin, table_label, created_at`)
      .eq("id", billId)
      .eq("restaurant_id", ctx.restaurantId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const b = data as BillRow & {
      restaurant_name: string;
      restaurant_address: string;
      restaurant_gstin: string;
      table_label: string;
      created_at: string;
    };

    const orders = await supabase
      .from("orders")
      .select("status, order_items(name, options_text, qty, unit_paise)")
      .eq("restaurant_id", ctx.restaurantId)
      .eq("session_id", b.session_id)
      .eq("status", "approved")
      .order("created_at", { ascending: true });
    if (orders.error) throw orders.error;

    return {
      restaurantName: b.restaurant_name,
      restaurantAddress: b.restaurant_address,
      restaurantGstin: b.restaurant_gstin,
      tableLabel: b.table_label,
      invoiceNo: b.invoice_no,
      createdAt: b.created_at,
      method: b.method,
      lines: billLines((orders.data ?? []) as unknown as { status: string; order_items: ItemRow[] }[]),
      subtotalPaise: b.subtotal_paise,
      discountPaise: b.discount_paise,
      discountPercent: b.discount_percent,
      gstRate: Number(b.gst_rate),
      cgstPaise: b.cgst_paise,
      sgstPaise: b.sgst_paise,
      roundOffPaise: b.round_off_paise,
      totalPaise: b.total_paise,
    };
  } catch (error) {
    menuDbMessage(error as { code?: string }, "load bill");
    return "error";
  }
}
