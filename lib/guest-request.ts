// One request_id for each exact cart, so a retry after a dropped
// connection can never place the same order twice (place_order returns the
// earlier order for a request_id it has seen).
//
// - Tap Place order: a new id, unless this exact cart is still waiting
//   for an answer, then the same id.
// - The answer is unknown (no internet, timeout): the cart stays locked and
//   keeps its id. We retry by ourselves only for 2 minutes after the tap.
//   After that only the guest's own Try again sends it, with the same id.
// - A clear success or refusal: forget the id. Ordering the same dishes
//   again later gets a new id, so it is a new order.
// No imports, so Node's test runner can load it directly.

export const AUTO_RETRY_MS = 2 * 60 * 1000;

export type PendingOrder = {
  requestId: string;
  /** cartFingerprint() of the cart this id belongs to. */
  fingerprint: string;
  /** When the guest last tapped Place order or Try again. */
  tappedAt: number;
  /** "sending": waiting for the answer now. "unknown": the answer never came. */
  state: "sending" | "unknown";
  /** Exactly what was sent. Every retry sends this again, never the cart as it is now. */
  payload?: unknown;
};

export type Outcome = "success" | "refused" | "unknown";

/** A version 4 UUID from 16 random bytes (crypto.getRandomValues works on http too). */
export function uuidFromBytes(bytes: Uint8Array): string {
  if (bytes.length < 16) throw new Error("need 16 random bytes");
  const b = Array.from(bytes.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * The guest tapped Place order (or Try again). Returns what to send, or
 * "locked" if a different cart is still waiting for its answer.
 */
export function tapPlaceOrder(
  pending: PendingOrder | null,
  fingerprint: string,
  now: number,
  newId: () => string,
): PendingOrder | "locked" {
  if (pending) {
    if (pending.fingerprint !== fingerprint) return "locked";
    return { ...pending, tappedAt: now, state: "sending" };
  }
  return { requestId: newId(), fingerprint, tappedAt: now, state: "sending" };
}

/** After the server answered, or did not. */
export function afterSend(pending: PendingOrder, outcome: Outcome): PendingOrder | null {
  if (outcome === "unknown") return { ...pending, state: "unknown" };
  return null;
}

/** May we send it again without the guest tapping? Only for 2 minutes after the tap. */
export function mayAutoRetry(pending: PendingOrder | null, now: number): boolean {
  return !!pending && pending.state === "unknown" && now - pending.tappedAt < AUTO_RETRY_MS;
}

/** The cart cannot be changed while an order for it may be on its way. */
export function cartLocked(pending: PendingOrder | null): boolean {
  return pending !== null;
}

/** Reads a saved PendingOrder from the phone's storage. Anything odd is dropped. */
export function readPending(value: unknown): PendingOrder | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  if (typeof p.requestId !== "string" || typeof p.fingerprint !== "string" || typeof p.tappedAt !== "number") return null;
  // After a refresh, a "sending" order never got its answer: it is unknown.
  return { requestId: p.requestId, fingerprint: p.fingerprint, tappedAt: p.tappedAt, state: "unknown", payload: p.payload };
}
