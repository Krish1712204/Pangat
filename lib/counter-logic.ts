// Counter screen rules: table states, payment checks and messages.
// No imports, so Node's test runner can load it directly.

export type TableState = "free" | "check_code" | "food_coming" | "eating" | "wants_to_pay" | "paid";

export const STATE_LABEL: Record<TableState, string> = {
  free: "Free",
  check_code: "Check code",
  food_coming: "Food coming",
  eating: "Eating",
  wants_to_pay: "Wants to pay",
  paid: "Paid",
};

export type FloorOrder = {
  status: "waiting" | "approved" | "rejected";
  kots: ("new" | "cooking" | "ready" | "served")[];
  items: { qty: number; unitPaise: number }[];
};

export type FloorSession = {
  payRequested: boolean;
  hasBill: boolean;
  orders: FloorOrder[];
};

/**
 * One state per table. When several fit, the first wins:
 * Paid, Check code, Wants to pay, Food coming, Eating, Free.
 */
export function tableState(session: FloorSession | null): TableState {
  if (!session) return "free";
  if (session.hasBill) return "paid";
  if (session.orders.some((o) => o.status === "waiting")) return "check_code";
  if (session.payRequested) return "wants_to_pay";
  const approved = session.orders.filter((o) => o.status === "approved");
  if (approved.some((o) => o.kots.length === 0 || o.kots.some((k) => k !== "served"))) return "food_coming";
  if (approved.length) return "eating";
  return "free";
}

/** The food total before discount and GST: approved dishes only. Not the bill. */
export function foodTotal(orders: FloorOrder[]): number {
  return orders
    .filter((o) => o.status === "approved")
    .reduce((sum, o) => sum + o.items.reduce((s, i) => s + i.qty * i.unitPaise, 0), 0);
}

/** Kitchen tickets of approved orders that are not served yet. */
export function unservedTickets(orders: FloorOrder[]): number {
  return orders.filter((o) => o.status === "approved").reduce((sum, o) => sum + o.kots.filter((k) => k !== "served").length, 0);
}

export const DISCOUNTS = [0, 5, 10, 15, 20] as const;
export const METHODS = ["cash", "upi", "card"] as const;
export type Method = (typeof METHODS)[number];
export const METHOD_LABEL: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", online: "Online" };

export type PaymentCheck =
  | { ok: true }
  | { ok: false; reason: "changed"; newTotal: number; message: string }
  | { ok: false; reason: "nothing" | "waiting" | "paid"; message: string };

/**
 * Just before take_payment: the bill read again must match what staff
 * confirmed. If not, stop and show the new total.
 */
export function checkBeforePayment(input: {
  shownTotal: number;
  freshTotal: number;
  hasWaiting: boolean;
  alreadyPaid: boolean;
  formatRupees: (paise: number) => string;
}): PaymentCheck {
  if (input.alreadyPaid) return { ok: false, reason: "paid", message: "This bill is already paid." };
  if (input.hasWaiting) {
    return { ok: false, reason: "waiting", message: "An order is still waiting. Check its code before taking payment." };
  }
  if (input.freshTotal <= 0) return { ok: false, reason: "nothing", message: "There is nothing to pay on this table." };
  if (input.freshTotal !== input.shownTotal) {
    return {
      ok: false,
      reason: "changed",
      newTotal: input.freshTotal,
      message: `The bill changed. The new total is ${input.formatRupees(input.freshTotal)}, not ${input.formatRupees(input.shownTotal)}. Please check it and take payment again.`,
    };
  }
  return { ok: true };
}

export type Difference =
  | { kind: "same" }
  | { kind: "collect"; amount: number }
  | { kind: "return"; amount: number };

/** After take_payment: the saved bill against the amount staff confirmed. */
export function paymentDifference(confirmed: number, saved: number): Difference {
  if (saved === confirmed) return { kind: "same" };
  return saved > confirmed ? { kind: "collect", amount: saved - confirmed } : { kind: "return", amount: confirmed - saved };
}

/** Database refusals as plain messages. "fresh": also load the screen again. */
export function counterError(raw: string | null | undefined): { message: string; fresh: boolean } {
  const text = raw ?? "";
  if (/already checked/i.test(text)) return { message: "This was already checked.", fresh: true };
  if (/already paid/i.test(text)) return { message: "This bill is already paid.", fresh: true };
  if (/check the waiting order first/i.test(text)) {
    return { message: "An order is still waiting. Check its code before taking payment.", fresh: true };
  }
  if (/nothing to pay/i.test(text)) return { message: "There is nothing to pay on this table.", fresh: true };
  if (/table is closed/i.test(text)) return { message: "This table was already cleared.", fresh: true };
  if (/take the payment first/i.test(text)) return { message: "Take the payment before clearing the table.", fresh: true };
  if (/already moved/i.test(text)) return { message: "This was already moved.", fresh: true };
  if (/not allowed/i.test(text)) return { message: "You are not allowed to do this.", fresh: false };
  return { message: "Something went wrong. Please try again.", fresh: true };
}

/** A failed database call from a server action, as a plain message. No code: the database was not reached. */
export function actionFailure(error: { message?: string; code?: string } | null): { ok: false; error: string } {
  if (error && !error.code) return { ok: false, error: "Could not reach the database. Check your internet and try again." };
  return { ok: false, error: counterError(error?.message).message };
}

/** "just now", "1 min", "12 min", "1 hr 5 min". */
export function waitingFor(createdAt: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(createdAt)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}
