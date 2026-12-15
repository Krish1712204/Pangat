import type { TableState } from "@/lib/counter-logic";

// What the counter screen receives. Money is whole paise.

export type CounterLine = { name: string; options: string; qty: number };

export type WaitingOrder = {
  id: string;
  no: number;
  code: string;
  tableId: string;
  tableLabel: string;
  createdAt: string;
  note: string;
  lines: CounterLine[];
};

export type CounterTable = {
  id: string;
  label: string;
  /** For "Order for guest": the table's own guest page. */
  token: string;
  sessionId: string | null;
  state: TableState;
  waiterCalled: boolean;
  hasWaiting: boolean;
  /** Approved dishes before discount and GST. Not the bill. */
  foodPaise: number;
  paidBillId: string | null;
  /** Kitchen tickets not served yet: warn before clearing the table. */
  unservedTickets: number;
};

export type TodayBill = {
  id: string;
  invoiceNo: string;
  tableLabel: string;
  totalPaise: number;
  method: string;
  createdAt: string;
};

export type BillAmounts = {
  subtotalPaise: number;
  discountPaise: number;
  discountPercent: number;
  gstRate: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
};

export type SelectedBill = BillAmounts & {
  sessionId: string;
  lines: (CounterLine & { totalPaise: number })[];
  /** Set once paid: the amounts above then come from the bills table. */
  paid: { billId: string; invoiceNo: string; method: string } | null;
};

export type CounterData = {
  /** Only used to listen for this restaurant's live updates. Actions never accept it. */
  restaurantId: string;
  /** The server's clock when this was loaded. Waiting times use it, not the device's clock. */
  serverNow: number;
  restaurantName: string;
  gstRate: number;
  gstin: string;
  isOwner: boolean;
  waiting: WaitingOrder[];
  tables: CounterTable[];
  todayBills: TodayBill[];
  /** Owner only. */
  sales: { totalPaise: number; count: number } | null;
  selected: SelectedBill | null;
};

export type ActionResult = { ok: true; notice?: string } | { ok: false; error: string };

export type PaymentResult =
  | { ok: false; error: string }
  | { ok: false; changedTotal: number; error: string }
  | {
      ok: true;
      billId: string;
      invoiceNo: string;
      confirmedPaise: number;
      savedPaise: number;
    };
