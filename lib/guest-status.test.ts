import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { orderStage, placeOrderError, sameSiteRequest, shouldPoll, stepsDone, visitState } from "./guest-status.ts";

describe("order stage", () => {
  it("waiting and rejected orders", () => {
    assert.equal(orderStage("waiting", []), "waiting");
    assert.equal(orderStage("rejected", []), "rejected");
    assert.equal(stepsDone("waiting"), 0);
  });

  it("an approved order is as far as its slowest kitchen ticket", () => {
    assert.equal(orderStage("approved", ["new"]), "accepted");
    assert.equal(orderStage("approved", ["cooking", "ready"]), "cooking");
    assert.equal(orderStage("approved", ["ready", "served"]), "ready");
    assert.equal(orderStage("approved", ["served", "served"]), "served");
    assert.equal(orderStage("approved", ["new", "served"]), "accepted");
    assert.equal(orderStage("approved", []), "accepted");
    assert.equal(stepsDone("accepted"), 1);
    assert.equal(stepsDone("served"), 4);
  });
});

describe("visit state", () => {
  it("covers every case", () => {
    assert.equal(visitState(null), "new");
    assert.equal(visitState({ status: "open", hasBill: false }), "open");
    assert.equal(visitState({ status: "open", hasBill: true }), "paid");
    assert.equal(visitState({ status: "closed", hasBill: true }), "cleared");
    // reject_order closes a visit where nothing was accepted.
    assert.equal(visitState({ status: "closed", hasBill: false }), "not_accepted");
  });

  it("refreshes only while the page is visible and the visit can still change", () => {
    assert.equal(shouldPoll("open", true), true);
    assert.equal(shouldPoll("paid", true), true);
    assert.equal(shouldPoll("open", false), false);
    assert.equal(shouldPoll("new", true), false);
    assert.equal(shouldPoll("cleared", true), false);
    assert.equal(shouldPoll("not_accepted", true), false);
  });
});

describe("place_order errors", () => {
  it("become plain messages", () => {
    assert.equal(placeOrderError("This QR code is not valid").code, "bad_qr");
    assert.equal(placeOrderError("This table is already paid. Please ask staff to clear it").code, "paid");
    assert.equal(placeOrderError("Please wait for staff to check your earlier orders").code, "too_many_waiting");
    assert.deepEqual(placeOrderError("Paneer tikka is sold out"), {
      code: "unavailable",
      message: "Paneer tikka is sold out.",
      dishName: "Paneer tikka",
    });
    assert.equal(placeOrderError("A dish in your cart is no longer on the menu").code, "unavailable");
    assert.deepEqual(placeOrderError("Please choose the options for Misal pav again"), {
      code: "options",
      message: "Please choose the options for Misal pav again.",
      dishName: "Misal pav",
    });
    assert.equal(placeOrderError("The cart is empty or too big").code, "bad_cart");
  });

  it("never shows unknown database text", () => {
    const result = placeOrderError('duplicate key value violates unique constraint "orders_pkey"');
    assert.equal(result.code, "failed");
    assert.doesNotMatch(result.message, /duplicate|constraint/);
    assert.equal(placeOrderError(undefined).code, "failed");
  });
});

describe("same-site check for guest POSTs", () => {
  const normal = {
    origin: "https://pangat.example",
    host: "pangat.example",
    secFetchSite: "same-origin",
    contentType: "application/json",
  };

  it("a normal order from our own page passes", () => {
    assert.equal(sameSiteRequest(normal), true);
    assert.equal(sameSiteRequest({ ...normal, contentType: "application/json; charset=utf-8" }), true);
    // Older browsers without Sec-Fetch-Site still send Origin.
    assert.equal(sameSiteRequest({ ...normal, secFetchSite: null }), true);
    assert.equal(
      sameSiteRequest({ origin: "http://localhost:3000", host: "localhost:3000", secFetchSite: "same-origin", contentType: "application/json" }),
      true,
    );
  });

  it("a request from another site is refused", () => {
    assert.equal(sameSiteRequest({ ...normal, origin: "https://evil.example", secFetchSite: "cross-site" }), false);
    assert.equal(sameSiteRequest({ ...normal, origin: "https://evil.example", secFetchSite: null }), false);
    assert.equal(sameSiteRequest({ ...normal, secFetchSite: "same-site" }), false);
    assert.equal(sameSiteRequest({ ...normal, origin: "http://pangat.example:8080" }), false);
  });

  it("refuses a missing or null Origin, and form posts", () => {
    assert.equal(sameSiteRequest({ ...normal, origin: null }), false);
    assert.equal(sameSiteRequest({ ...normal, origin: "null" }), false);
    assert.equal(sameSiteRequest({ ...normal, contentType: "application/x-www-form-urlencoded" }), false);
    assert.equal(sameSiteRequest({ ...normal, contentType: null }), false);
  });
});
