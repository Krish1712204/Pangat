import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { addToCart, cartFingerprint } from "./guest-cart.ts";
import {
  AUTO_RETRY_MS,
  afterSend,
  cartLocked,
  mayAutoRetry,
  readPending,
  tapPlaceOrder,
  uuidFromBytes,
  type PendingOrder,
} from "./guest-request.ts";

let counter = 0;
const newId = () => `id-${++counter}`;
const dish = "00000000-0000-4000-8000-000000000001";
const cart = addToCart([], dish, [], 2).lines;
const fp = cartFingerprint(cart, "");

function tap(pending: PendingOrder | null, fingerprint = fp, now = 1_000) {
  const result = tapPlaceOrder(pending, fingerprint, now, newId);
  assert.notEqual(result, "locked");
  return result as PendingOrder;
}

describe("request_id", () => {
  it("a new cart gets a new id and locks the cart", () => {
    const sent = tap(null);
    assert.equal(sent.state, "sending");
    assert.ok(sent.requestId.startsWith("id-"));
    assert.equal(cartLocked(sent), true);
  });

  it("an unknown result keeps the same id for the same cart", () => {
    const sent = tap(null);
    const unknown = afterSend(sent, "unknown")!;
    assert.equal(unknown.state, "unknown");
    assert.equal(cartLocked(unknown), true);
    const again = tap(unknown, fp, 5_000);
    assert.equal(again.requestId, sent.requestId);
    assert.equal(again.tappedAt, 5_000);
  });

  it("a different cart cannot be sent while one is unknown", () => {
    const unknown = afterSend(tap(null), "unknown")!;
    const other = cartFingerprint(addToCart([], dish, [], 3).lines, "");
    assert.equal(tapPlaceOrder(unknown, other, 2_000, newId), "locked");
  });

  it("a clear success or refusal unlocks the cart", () => {
    assert.equal(afterSend(tap(null), "success"), null);
    assert.equal(afterSend(tap(null), "refused"), null);
  });

  it("after a success, the same dishes ordered again get a new id", () => {
    const first = tap(null);
    const done = afterSend(first, "success");
    assert.equal(done, null);
    // Guests often order the same thing twice: it is a new order.
    const second = tap(done, fp);
    assert.notEqual(second.requestId, first.requestId);
  });

  it("after a refusal (prices changed, sold out), the next try gets a new id", () => {
    const first = tap(null);
    const second = tap(afterSend(first, "refused"), fp);
    assert.notEqual(second.requestId, first.requestId);
  });
});

describe("automatic retry", () => {
  it("only for 2 minutes after the tap", () => {
    const unknown = afterSend(tap(null, fp, 10_000), "unknown")!;
    assert.equal(mayAutoRetry(unknown, 10_000 + 1), true);
    assert.equal(mayAutoRetry(unknown, 10_000 + AUTO_RETRY_MS - 1), true);
    assert.equal(mayAutoRetry(unknown, 10_000 + AUTO_RETRY_MS), false);
    assert.equal(mayAutoRetry(unknown, 10_000 + 60 * 60 * 1000), false);
  });

  it("never while sending, and never without a pending order", () => {
    assert.equal(mayAutoRetry(tap(null, fp, 0), 1), false);
    assert.equal(mayAutoRetry(null, 1), false);
  });

  it("a Try again tap starts a new 2 minutes, with the same id", () => {
    const old = afterSend(tap(null, fp, 0), "unknown")!;
    assert.equal(mayAutoRetry(old, AUTO_RETRY_MS + 5), false);
    const tapped = afterSend(tap(old, fp, AUTO_RETRY_MS + 5), "unknown")!;
    assert.equal(tapped.requestId, old.requestId);
    assert.equal(mayAutoRetry(tapped, AUTO_RETRY_MS + 10), true);
  });

  it("after a refresh, a saved order counts as unknown and keeps its tap time", () => {
    const saved = JSON.parse(JSON.stringify(tap(null, fp, 50_000)));
    const loaded = readPending(saved)!;
    assert.equal(loaded.state, "unknown");
    assert.equal(loaded.tappedAt, 50_000);
    assert.equal(mayAutoRetry(loaded, 50_000 + AUTO_RETRY_MS + 1), false);
    assert.equal(readPending({ requestId: 1 }), null);
    assert.equal(readPending(null), null);
  });
});

describe("uuidFromBytes", () => {
  it("makes a version 4 UUID", () => {
    const bytes = new Uint8Array(16).map((_, i) => i * 17);
    const value = uuidFromBytes(bytes);
    assert.match(value, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("what a retry sends", () => {
  it("keeps exactly what was sent, also after a refresh", () => {
    const payload = { lines: cart, note: "less salt", total: 4000 };
    const sent = { ...tap(null), payload };
    const loaded = readPending(JSON.parse(JSON.stringify(afterSend(sent, "unknown"))))!;
    assert.deepEqual(loaded.payload, payload);
    assert.equal(loaded.requestId, sent.requestId);
  });
});
