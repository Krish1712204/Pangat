import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MAX_LINES,
  MAX_QTY,
  addToCart,
  cartFingerprint,
  changeQty,
  lineKey,
  optionProblem,
  optionsText,
  priceCart,
  readOrderRequest,
  toOrderLines,
  unitPrice,
  type GuestDish,
  type GuestMenu,
} from "./guest-cart.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const paneer: GuestDish = {
  id: id(1),
  sectionId: id(100),
  name: "Paneer tikka",
  description: "",
  pricePaise: 26000,
  isVeg: true,
  available: true,
  photo: null,
  options: [
    { id: id(11), kind: "size", name: "Half", pricePaise: 26000 },
    { id: id(12), kind: "size", name: "Full", pricePaise: 42000 },
    { id: id(13), kind: "choice", name: "Mild", pricePaise: 0 },
    { id: id(14), kind: "choice", name: "Spicy", pricePaise: 0 },
    { id: id(15), kind: "extra", name: "Extra chutney", pricePaise: 2000 },
    { id: id(16), kind: "extra", name: "Onion", pricePaise: 0 },
  ],
};
const misal: GuestDish = {
  id: id(2),
  sectionId: id(100),
  name: "Misal pav",
  description: "",
  pricePaise: 14000,
  isVeg: true,
  available: true,
  photo: null,
  options: [
    { id: id(21), kind: "extra", name: "Extra pav", pricePaise: 2000 },
    { id: id(22), kind: "extra", name: "Curd", pricePaise: 2500 },
  ],
};
const chai: GuestDish = { ...misal, id: id(3), name: "Chai", pricePaise: 2000, options: [] };
const menu: GuestMenu = { sections: [{ id: id(100), name: "Starters" }], dishes: [paneer, misal, chai] };

describe("options", () => {
  it("a size replaces the dish price", () => {
    assert.equal(unitPrice(paneer, [id(12)]), 42000);
    assert.equal(unitPrice(paneer, [id(11)]), 26000);
  });

  it("a spice level is free and extras are added", () => {
    assert.equal(unitPrice(paneer, [id(12), id(14), id(15)]), 44000);
    assert.equal(unitPrice(paneer, [id(12), id(16)]), 42000); // a free extra
    assert.equal(unitPrice(misal, [id(21), id(22)]), 14000 + 2000 + 2500);
    assert.equal(unitPrice(chai, []), 2000);
  });

  it("follows place_order's rules", () => {
    assert.equal(optionProblem(paneer, [id(12)]), null);
    assert.equal(optionProblem(paneer, []), "pick_size");
    assert.equal(optionProblem(paneer, [id(14)]), "pick_size");
    assert.equal(optionProblem(paneer, [id(11), id(12)]), "one_size");
    assert.equal(optionProblem(paneer, [id(11), id(13), id(14)]), "one_choice");
    assert.equal(optionProblem(paneer, [id(11), id(11)]), "repeated");
    assert.equal(optionProblem(paneer, [id(11), id(21)]), "unknown"); // another dish's option
    assert.equal(optionProblem(chai, []), null);
    assert.equal(optionProblem(misal, []), null); // extras are optional
  });

  it("writes options in place_order's order: size, spice level, extras", () => {
    assert.equal(optionsText(paneer, [id(15), id(14), id(12)]), "Full, Spicy, Extra chutney");
  });
});

describe("cart totals", () => {
  it("adds up every line", () => {
    let lines = addToCart([], paneer.id, [id(12), id(15)]).lines; // 440
    lines = addToCart(lines, misal.id, [], 2).lines; // 2 x 140
    lines = addToCart(lines, chai.id, [], 3).lines; // 3 x 20
    const priced = priceCart(menu, lines);
    assert.equal(priced.totalPaise, 44000 + 28000 + 6000);
    assert.equal(priced.count, 6);
    assert.equal(priced.problems.length, 0);
  });

  it("the same dish with the same options joins one line, in any order", () => {
    let lines = addToCart([], paneer.id, [id(12), id(15)]).lines;
    lines = addToCart(lines, paneer.id, [id(15), id(12)]).lines;
    assert.equal(lines.length, 1);
    assert.equal(lines[0].qty, 2);
    lines = addToCart(lines, paneer.id, [id(11)]).lines;
    assert.equal(lines.length, 2);
  });

  it("one more, one less, and gone at zero", () => {
    let lines = addToCart([], chai.id, []).lines;
    const key = lineKey(chai.id, []);
    lines = changeQty(lines, key, 1).lines;
    assert.equal(lines[0].qty, 2);
    lines = changeQty(lines, key, -2).lines;
    assert.deepEqual(lines, []);
  });

  it("keeps to 50 of a dish and 40 different lines", () => {
    let lines = addToCart([], chai.id, [], MAX_QTY).lines;
    const more = addToCart(lines, chai.id, []);
    assert.equal(more.lines[0].qty, MAX_QTY);
    assert.match(more.error ?? "", /at most 50/);
    assert.match(changeQty(lines, lines[0].key, 1).error ?? "", /at most 50/);

    lines = [];
    for (let n = 0; n < MAX_LINES; n += 1) lines = addToCart(lines, id(1000 + n), []).lines;
    const full = addToCart(lines, chai.id, []);
    assert.equal(full.lines.length, MAX_LINES);
    assert.match(full.error ?? "", /cart is full/);
  });

  it("does not count sold out, missing or changed dishes, and says which", () => {
    const lines = [
      ...addToCart([], chai.id, [], 2).lines,
      ...addToCart([], misal.id, []).lines,
      ...addToCart([], paneer.id, [id(12)]).lines,
      ...addToCart([], id(999), []).lines,
    ];
    const changed: GuestMenu = {
      ...menu,
      dishes: [
        chai,
        { ...misal, available: false },
        { ...paneer, options: paneer.options.filter((o) => o.id !== id(12)) }, // "Full" removed
      ],
    };
    const priced = priceCart(changed, lines);
    assert.equal(priced.totalPaise, 4000);
    assert.equal(priced.count, 2);
    assert.deepEqual(
      priced.problems.map((p) => [p.name, p.problem]),
      [["Misal pav", "sold_out"], ["Paneer tikka", "options"], ["A dish", "missing"]],
    );
  });

  it("a new price shows in the total", () => {
    const lines = addToCart([], chai.id, [], 2).lines;
    const dearer: GuestMenu = { ...menu, dishes: [{ ...chai, pricePaise: 2500 }] };
    assert.equal(priceCart(menu, lines).totalPaise, 4000);
    assert.equal(priceCart(dearer, lines).totalPaise, 5000);
  });
});

describe("cartFingerprint and order lines", () => {
  it("is the same for the same cart built in any order, and changes with any change", () => {
    const a = addToCart(addToCart([], chai.id, []).lines, paneer.id, [id(15), id(12)]).lines;
    const b = addToCart(addToCart([], paneer.id, [id(12), id(15)]).lines, chai.id, []).lines;
    assert.equal(cartFingerprint(a, " less salt "), cartFingerprint(b, "less salt"));
    assert.notEqual(cartFingerprint(a, ""), cartFingerprint(a, "less salt"));
    assert.notEqual(cartFingerprint(a, ""), cartFingerprint(changeQty(a, a[0].key, 1).lines, ""));
  });

  it("sends ids and amounts only, never prices", () => {
    const lines = addToCart([], paneer.id, [id(15), id(12)]).lines;
    assert.deepEqual(toOrderLines(lines), [{ item: paneer.id, qty: 1, options: [id(12), id(15)] }]);
  });
});

describe("readOrderRequest", () => {
  const good = { requestId: id(500), lines: [{ item: chai.id, qty: 2, options: [] }], note: " less sugar ", total: 4000 };

  it("reads a good order", () => {
    const result = readOrderRequest(good);
    assert.ok(result.ok);
    assert.equal(result.order.note, "less sugar");
    assert.equal(result.order.shownTotalPaise, 4000);
    assert.equal(result.order.lines[0].qty, 2);
  });

  it("refuses anything odd", () => {
    for (const body of [
      null,
      "text",
      { ...good, requestId: "abc" },
      { ...good, lines: [] },
      { ...good, lines: [{ item: chai.id, qty: 0, options: [] }] },
      { ...good, lines: [{ item: chai.id, qty: 51, options: [] }] },
      { ...good, lines: [{ item: chai.id, qty: 1.5, options: [] }] },
      { ...good, lines: [{ item: "x", qty: 1, options: [] }] },
      { ...good, lines: [{ item: chai.id, qty: 1, options: ["x"] }] },
      { ...good, total: -1 },
      { ...good, total: "4000" },
      { ...good, lines: Array.from({ length: 41 }, () => good.lines[0]) },
    ]) {
      assert.equal(readOrderRequest(body).ok, false, JSON.stringify(body)?.slice(0, 80));
    }
  });
});
