import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  checkBeforePayment,
  counterError,
  foodTotal,
  paymentDifference,
  tableState,
  unservedTickets,
  waitingFor,
  type FloorOrder,
} from "./counter-logic.ts";
import { CART_MAX_AGE_MS, shouldEmptyCart } from "./guest-cart.ts";
import { checkGstin, gstinCheckChar, normalizeGstin } from "./gstin.ts";
import { formatIstDateTime, formatIstTime, istDayRange } from "./india-time.ts";
import { formatRupees } from "./money.ts";

const order = (status: FloorOrder["status"], kots: FloorOrder["kots"] = [], items = [{ qty: 1, unitPaise: 10000 }]): FloorOrder => ({
  status,
  kots,
  items,
});

describe("table states", () => {
  it("Free when nobody is seated", () => {
    assert.equal(tableState(null), "free");
  });

  it("each state", () => {
    const base = { payRequested: false, hasBill: false };
    assert.equal(tableState({ ...base, orders: [order("waiting")] }), "check_code");
    assert.equal(tableState({ ...base, orders: [order("approved", ["new"])] }), "food_coming");
    assert.equal(tableState({ ...base, orders: [order("approved", ["served", "ready"])] }), "food_coming");
    assert.equal(tableState({ ...base, orders: [order("approved", ["served", "served"])] }), "eating");
    assert.equal(tableState({ ...base, payRequested: true, orders: [order("approved", ["served"])] }), "wants_to_pay");
    assert.equal(tableState({ ...base, hasBill: true, orders: [order("approved", ["served"])] }), "paid");
  });

  it("the most urgent state wins", () => {
    // A new order to check beats eating and wanting to pay.
    assert.equal(
      tableState({ payRequested: true, hasBill: false, orders: [order("approved", ["served"]), order("waiting")] }),
      "check_code",
    );
    // Paid beats everything.
    assert.equal(tableState({ payRequested: true, hasBill: true, orders: [order("waiting")] }), "paid");
    // Wants to pay beats food still coming.
    assert.equal(tableState({ payRequested: true, hasBill: false, orders: [order("approved", ["cooking"])] }), "wants_to_pay");
    // Rejected orders do not count.
    assert.equal(tableState({ payRequested: false, hasBill: false, orders: [order("rejected"), order("approved", ["served"])] }), "eating");
  });

  it("counts kitchen tickets not served yet, for the Clear table warning", () => {
    assert.equal(unservedTickets([]), 0);
    assert.equal(unservedTickets([order("approved", ["served", "served"])]), 0);
    assert.equal(
      unservedTickets([order("approved", ["new", "served"]), order("approved", ["cooking", "ready"]), order("rejected"), order("waiting")]),
      3,
    );
  });

  it("food total counts approved dishes only, before discount and GST", () => {
    assert.equal(
      foodTotal([
        order("approved", ["new"], [{ qty: 2, unitPaise: 26000 }, { qty: 1, unitPaise: 2000 }]),
        order("waiting", [], [{ qty: 5, unitPaise: 10000 }]),
        order("rejected", [], [{ qty: 5, unitPaise: 10000 }]),
      ]),
      54000,
    );
  });

  it("waiting time", () => {
    const at = "2026-12-15T10:00:00.000Z";
    assert.equal(waitingFor(at, Date.parse(at) + 30_000), "just now");
    assert.equal(waitingFor(at, Date.parse(at) + 4 * 60_000 + 59_000), "4 min");
    assert.equal(waitingFor(at, Date.parse(at) + 65 * 60_000), "1 hr 5 min");
  });
});

describe("India dates", () => {
  it("today starts at midnight India time, which is 18:30 UTC the day before", () => {
    const { start, end } = istDayRange(new Date("2026-12-15T10:00:00Z")); // 3:30 pm IST
    assert.equal(start.toISOString(), "2026-12-14T18:30:00.000Z");
    assert.equal(end.toISOString(), "2026-12-15T18:30:00.000Z");
  });

  it("just after midnight India time is already the next day", () => {
    // 18:31 UTC on 15 Dec is 00:01 IST on 16 Dec.
    assert.equal(istDayRange(new Date("2026-12-15T18:31:00Z")).start.toISOString(), "2026-12-15T18:30:00.000Z");
    // 18:29 UTC on 15 Dec is 23:59 IST on 15 Dec.
    assert.equal(istDayRange(new Date("2026-12-15T18:29:00Z")).start.toISOString(), "2026-12-14T18:30:00.000Z");
    // Exactly midnight IST belongs to the new day.
    assert.equal(istDayRange(new Date("2026-12-15T18:30:00Z")).start.toISOString(), "2026-12-15T18:30:00.000Z");
  });

  it("works across month and year ends", () => {
    const { start } = istDayRange(new Date("2026-12-31T19:00:00Z")); // 00:30 IST on 1 Jan 2027
    assert.equal(start.toISOString(), "2026-12-31T18:30:00.000Z");
  });

  it("shows date and time in India time", () => {
    assert.equal(formatIstDateTime(new Date("2026-12-15T15:35:00Z")), "15 Dec 2026, 9:05 pm");
    assert.equal(formatIstDateTime(new Date("2026-12-31T18:45:00Z")), "1 Jan 2027, 12:15 am");
    assert.equal(formatIstTime(new Date("2026-12-15T06:30:00Z")), "12:00 pm");
    assert.equal(formatIstTime(new Date("2026-12-14T18:30:00Z")), "12:00 am");
  });
});

describe("GSTIN", () => {
  it("accepts real GSTINs", () => {
    assert.deepEqual(checkGstin("27AAPFU0939F1ZV"), { ok: true, gstin: "27AAPFU0939F1ZV" });
    assert.deepEqual(checkGstin("29AAGCB7383J1Z4"), { ok: true, gstin: "29AAGCB7383J1Z4" });
    assert.equal(gstinCheckChar("27AAPFU0939F1Z"), "V");
  });

  it("fixes small letters, spaces and dashes instead of refusing", () => {
    assert.equal(normalizeGstin(" 27aapfu 0939f1zv "), "27AAPFU0939F1ZV");
    assert.deepEqual(checkGstin("27 aapfu-0939f 1zv"), { ok: true, gstin: "27AAPFU0939F1ZV" });
  });

  it("allows no GSTIN", () => {
    assert.deepEqual(checkGstin("   "), { ok: true, gstin: "" });
  });

  it("refuses wrong ones with a clear reason", () => {
    assert.match((checkGstin("27AAPFU0939F1Z") as { error: string }).error, /15 characters\. This one has 14/);
    assert.match((checkGstin("27AAPFU0939F1ZW") as { error: string }).error, /typing mistake/); // wrong check character
    assert.match((checkGstin("27AAPF10939F1ZV") as { error: string }).error, /does not look right/); // PAN with a digit
    assert.match((checkGstin("27AAPFU0939F1XV") as { error: string }).error, /does not look right/); // no Z
    assert.match((checkGstin("27AAPFU0939F0ZV") as { error: string }).error, /does not look right/); // entity 0
    const bad = "40AAPFU0939F1Z";
    assert.match((checkGstin(bad + gstinCheckChar(bad)) as { error: string }).error, /not an Indian state code/);
    const centre = "99AAPFU0939F1Z";
    assert.equal(checkGstin(centre + gstinCheckChar(centre)).ok, true);
  });
});

describe("before and after take_payment", () => {
  const check = (shownTotal: number, freshTotal: number, extra: { hasWaiting?: boolean; alreadyPaid?: boolean } = {}) =>
    checkBeforePayment({ shownTotal, freshTotal, hasWaiting: false, alreadyPaid: false, formatRupees, ...extra });

  it("goes ahead when the total is the same", () => {
    assert.deepEqual(check(52500, 52500), { ok: true });
  });

  it("stops and shows the new total when it changed", () => {
    const result = check(52500, 55100);
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.reason === "changed" && result.newTotal === 55100);
    assert.equal(
      !result.ok && result.message,
      "The bill changed. The new total is ₹551, not ₹525. Please check it and take payment again.",
    );
    const lower = check(52500, 50000);
    assert.ok(!lower.ok && lower.reason === "changed" && lower.newTotal === 50000);
  });

  it("stops when there is nothing to pay, an order waits, or it is already paid", () => {
    assert.ok(!check(0, 0).ok);
    assert.equal((check(100, 100, { hasWaiting: true }) as { reason: string }).reason, "waiting");
    assert.equal((check(100, 100, { alreadyPaid: true }) as { reason: string }).reason, "paid");
  });

  it("after payment, says what to collect or return", () => {
    assert.deepEqual(paymentDifference(52500, 52500), { kind: "same" });
    assert.deepEqual(paymentDifference(52500, 55100), { kind: "collect", amount: 2600 });
    assert.deepEqual(paymentDifference(52500, 50000), { kind: "return", amount: 2500 });
  });

  it("turns database refusals into plain messages", () => {
    assert.equal(counterError("This order was already checked").message, "This was already checked.");
    assert.equal(counterError("This bill is already paid").message, "This bill is already paid.");
    assert.match(counterError("Check the waiting order first").message, /still waiting/);
    assert.match(counterError("Take the payment first").message, /before clearing/);
    assert.equal(counterError("relation does not exist").message, "Something went wrong. Please try again.");
  });
});

describe("old guest carts", () => {
  const now = 10 * CART_MAX_AGE_MS;
  const cart = { hasItems: true, updatedAt: now - 60_000, now, visitEnded: false, locked: false };

  it("keeps a fresh cart", () => {
    assert.equal(shouldEmptyCart(cart), false);
  });

  it("empties it 3 hours after the last change", () => {
    assert.equal(shouldEmptyCart({ ...cart, updatedAt: now - CART_MAX_AGE_MS + 1 }), false);
    assert.equal(shouldEmptyCart({ ...cart, updatedAt: now - CART_MAX_AGE_MS }), true);
    assert.equal(shouldEmptyCart({ ...cart, updatedAt: now - 3 * 24 * 60 * 60 * 1000 }), true);
    assert.equal(shouldEmptyCart({ ...cart, updatedAt: null }), true); // saved before we kept the time
  });

  it("empties it when the visit has ended", () => {
    assert.equal(shouldEmptyCart({ ...cart, visitEnded: true }), true);
  });

  it("never empties a locked cart whose order result is unknown", () => {
    assert.equal(shouldEmptyCart({ ...cart, locked: true, visitEnded: true }), false);
    assert.equal(shouldEmptyCart({ ...cart, locked: true, updatedAt: 0 }), false);
    assert.equal(shouldEmptyCart({ ...cart, locked: true, updatedAt: null }), false);
  });

  it("leaves an empty cart alone", () => {
    assert.equal(shouldEmptyCart({ ...cart, hasItems: false, visitEnded: true }), false);
  });
});
