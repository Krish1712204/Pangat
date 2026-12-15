import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_PAISE, formatRupees, paiseToInput, parseRupees } from "./money.ts";

function paise(input: string, options?: { allowZero?: boolean }) {
  const result = parseRupees(input, options);
  assert.ok(result.ok, `expected "${input}" to be accepted, got: ${result.ok ? "" : result.error}`);
  return result.paise;
}

function refused(input: unknown, options?: { allowZero?: boolean }) {
  const result = parseRupees(input, options);
  assert.equal(result.ok, false, `expected ${JSON.stringify(input)} to be refused`);
  return result.ok ? "" : result.error;
}

describe("parseRupees: accepted prices", () => {
  it("reads whole rupees", () => {
    assert.equal(paise("250"), 25000);
    assert.equal(paise("1"), 100);
    assert.equal(paise("99999"), 9999900);
  });

  it("reads 1 or 2 digits after the point exactly", () => {
    assert.equal(paise("250.5"), 25050);
    assert.equal(paise("250.50"), 25050);
    assert.equal(paise("249.99"), 24999);
    assert.equal(paise("0.01"), 1);
    assert.equal(paise("10.05"), 1005);
  });

  it("never has floating point errors", () => {
    // In floating point, 0.29 * 100 is 28.999999999999996 and 1.15 * 100 is 114.99999999999999.
    assert.equal(paise("0.29"), 29);
    assert.equal(paise("1.15"), 115);
    assert.equal(paise("4.35"), 435);
    for (let p = 1; p <= 100000; p += 1) {
      assert.equal(paise(paiseToInput(p)), p);
    }
  });

  it("allows spaces, a rupee sign, Rs and /-", () => {
    assert.equal(paise("  250  "), 25000);
    assert.equal(paise("₹250"), 25000);
    assert.equal(paise("₹ 250.50"), 25050);
    assert.equal(paise("Rs 250"), 25000);
    assert.equal(paise("Rs. 250"), 25000);
    assert.equal(paise("rs250"), 25000);
    assert.equal(paise("250/-"), 25000);
  });

  it("allows Western and Indian commas in the right places", () => {
    assert.equal(paise("1,250"), 125000);
    assert.equal(paise("12,345.60"), 1234560);
    assert.equal(paise("99,999.99"), MAX_PAISE);
  });

  it("allows leading zeros", () => {
    assert.equal(paise("0250"), 25000);
    assert.equal(paise("00.50"), 50);
  });

  it("allows zero only when asked (for free extras)", () => {
    assert.equal(paise("0", { allowZero: true }), 0);
    assert.equal(paise("0.00", { allowZero: true }), 0);
    assert.equal(paise("₹0", { allowZero: true }), 0);
  });
});

describe("parseRupees: refused prices", () => {
  it("refuses empty input", () => {
    assert.equal(refused(""), "Type a price.");
    assert.equal(refused("   "), "Type a price.");
    assert.equal(refused("₹"), "Type a price.");
    assert.equal(refused(undefined), "Type a price.");
    assert.equal(refused(250), "Type a price.");
  });

  it("refuses zero", () => {
    assert.equal(refused("0"), "The price must be more than ₹0.");
    assert.equal(refused("0.00"), "The price must be more than ₹0.");
    assert.equal(refused("000"), "The price must be more than ₹0.");
  });

  it("refuses negative prices, even when zero is allowed", () => {
    assert.equal(refused("-5"), "A price cannot be negative.");
    assert.equal(refused("-0.50"), "A price cannot be negative.");
    assert.equal(refused("₹-5"), "A price cannot be negative.");
    assert.equal(refused("−5"), "A price cannot be negative.");
    assert.equal(refused("-5", { allowZero: true }), "A price cannot be negative.");
  });

  it("refuses more than 2 digits after the point", () => {
    assert.equal(refused("2.555"), "Use at most 2 digits after the point, like 249.50.");
    assert.equal(refused("10.001"), "Use at most 2 digits after the point, like 249.50.");
  });

  it("refuses unclear text", () => {
    for (const input of [
      "abc",
      "12a",
      "1.2.3",
      "1e3",
      "1E3",
      "0x10",
      "Infinity",
      "NaN",
      ".5",
      "250.",
      "1,2,3",
      "12,34",
      "1,2345",
      ",250",
      "250,",
      "1 250",
      "+250",
      "250 rupees",
      "२५०", // Devanagari digits
      "２５０", // full-width digits
    ]) {
      assert.match(refused(input), /Type the price in rupees/, input);
    }
  });

  it("refuses prices over Rs 99,999.99", () => {
    assert.equal(refused("100000"), "The price must be at most ₹99,999.99.");
    assert.equal(refused("1,00,000"), "The price must be at most ₹99,999.99.");
    assert.equal(refused("99999999999999999999"), "The price must be at most ₹99,999.99.");
  });
});

describe("showing paise as rupees", () => {
  it("paiseToInput gives text the owner can edit", () => {
    assert.equal(paiseToInput(25000), "250");
    assert.equal(paiseToInput(25050), "250.50");
    assert.equal(paiseToInput(25005), "250.05");
    assert.equal(paiseToInput(1), "0.01");
  });

  it("formatRupees uses Indian commas", () => {
    assert.equal(formatRupees(26000), "₹260");
    assert.equal(formatRupees(24950), "₹249.50");
    assert.equal(formatRupees(9999999), "₹99,999.99");
    assert.equal(formatRupees(12500000), "₹1,25,000");
    assert.equal(formatRupees(0), "₹0");
  });
});
