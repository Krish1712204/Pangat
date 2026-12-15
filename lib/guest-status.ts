// Order and visit states for the guest pages, the place_order error
// messages, and the same-site check for guest POST requests.
// No imports, so Node's test runner can load it directly.

export type KotStatus = "new" | "cooking" | "ready" | "served";
export type OrderStatus = "waiting" | "approved" | "rejected";
export type Stage = "waiting" | "rejected" | "accepted" | "cooking" | "ready" | "served";

/** The demo's tracker: Accepted, Cooking, Ready, Served. */
export const STEPS = ["Accepted", "Cooking", "Ready", "Served"] as const;

const KOT_STAGE: Record<KotStatus, Stage> = { new: "accepted", cooking: "cooking", ready: "ready", served: "served" };
const ORDER: Stage[] = ["accepted", "cooking", "ready", "served"];

export function kotStage(status: KotStatus): Stage {
  return KOT_STAGE[status];
}

/** An approved order is only as far as its slowest kitchen ticket. */
export function orderStage(status: OrderStatus, kots: KotStatus[]): Stage {
  if (status === "waiting") return "waiting";
  if (status === "rejected") return "rejected";
  if (kots.length === 0) return "accepted";
  return ORDER[Math.min(...kots.map((k) => ORDER.indexOf(KOT_STAGE[k])))];
}

/** How many tracker steps are done (1 to 4), or 0 before approval. */
export function stepsDone(stage: Stage): number {
  const index = ORDER.indexOf(stage);
  return index < 0 ? 0 : index + 1;
}

export type Visit =
  /** No visit for this phone yet. */
  | "new"
  /** Ordering and eating. */
  | "open"
  /** The bill is paid, staff have not cleared the table yet. */
  | "paid"
  /** Paid and cleared: the visit is over. */
  | "cleared"
  /** Closed without a bill: every order was rejected (reject_order closes it). */
  | "not_accepted";

export function visitState(session: { status: "open" | "closed"; hasBill: boolean } | null): Visit {
  if (!session) return "new";
  if (session.status === "open") return session.hasBill ? "paid" : "open";
  return session.hasBill ? "cleared" : "not_accepted";
}

/** Refresh the status only while something can still change. */
export function shouldPoll(visit: Visit, pageVisible: boolean): boolean {
  return pageVisible && (visit === "open" || visit === "paid");
}

export type PlaceOrderError =
  | { code: "bad_qr"; message: string }
  | { code: "paid"; message: string }
  | { code: "too_many_waiting"; message: string }
  | { code: "unavailable"; message: string; dishName: string | null }
  | { code: "options"; message: string; dishName: string | null }
  | { code: "bad_cart"; message: string }
  | { code: "failed"; message: string };

export const MESSAGES = {
  badQr: "This QR code is not valid. Please ask our staff for help.",
  paid: "This table's bill is already paid. Please ask our staff to clear the table before ordering.",
  tooMany: "Please wait for staff to check your earlier orders, then order more.",
  failed: "Your order could not be placed. Please try again.",
};

/** Turns place_order's errors into plain messages. Never shows the raw text. */
export function placeOrderError(raw: string | null | undefined): PlaceOrderError {
  const text = raw ?? "";
  if (/QR code is not valid/i.test(text)) return { code: "bad_qr", message: MESSAGES.badQr };
  if (/already paid/i.test(text)) return { code: "paid", message: MESSAGES.paid };
  if (/wait for staff to check/i.test(text)) return { code: "too_many_waiting", message: MESSAGES.tooMany };
  const sold = /^(.+) is sold out$/i.exec(text.trim());
  if (sold) return { code: "unavailable", message: `${sold[1]} is sold out.`, dishName: sold[1] };
  if (/no longer on the menu/i.test(text)) {
    return { code: "unavailable", message: "A dish in your cart is no longer on the menu.", dishName: null };
  }
  const options = /choose the options for (.+) again/i.exec(text);
  if (options) {
    return { code: "options", message: `Please choose the options for ${options[1]} again.`, dishName: options[1] };
  }
  if (/cart is empty or too big/i.test(text)) return { code: "bad_cart", message: "Your cart is empty or too big." };
  return { code: "failed", message: MESSAGES.failed };
}

/**
 * Guest POSTs must come from our own pages. The browser sets Origin and
 * Sec-Fetch-Site itself; another site cannot fake them.
 */
export function sameSiteRequest(headers: {
  origin: string | null;
  host: string | null;
  secFetchSite: string | null;
  contentType: string | null;
}): boolean {
  if (headers.secFetchSite && headers.secFetchSite !== "same-origin") return false;
  if (!headers.contentType || !/^application\/json\b/i.test(headers.contentType)) return false;
  if (!headers.origin || !headers.host || headers.origin === "null") return false;
  try {
    return new URL(headers.origin).host.toLowerCase() === headers.host.toLowerCase();
  } catch {
    return false;
  }
}
