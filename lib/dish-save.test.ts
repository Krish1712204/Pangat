import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  duplicateOptionProblem,
  planOptionChanges,
  saveDish,
  type DishFields,
  type DishRow,
  type DishStore,
  type OptionInput,
  type OptionRow,
  type PhotoStep,
  type SaveRequest,
  type StoreResult,
} from "./dish-save.ts";

// An in-memory database that writes down every call, can fail on any
// chosen call, and remembers what a guest could order after every write.
class FakeStore implements DishStore {
  dishes = new Map<string, DishRow>();
  options = new Map<string, OptionRow & { dishId: string }>();
  calls: string[] = [];
  /** Every write, in order. */
  writes: string[] = [];
  /** What a guest could order after each write. null means Sold out. */
  guestView: (string | null)[] = [];
  failOn: (call: string, writeIndex: number) => boolean = () => false;
  private next = 1;

  constructor(dish?: DishRow, options: OptionRow[] = []) {
    if (dish) this.dishes.set(dish.id, { ...dish });
    for (const o of options) this.options.set(o.id, { ...o, dishId: dish!.id });
  }

  /** The prices a guest pays for this dish right now, as text. */
  menuFor(dishId: string): string {
    const dish = this.dishes.get(dishId)!;
    const opts = [...this.options.values()]
      .filter((o) => o.dishId === dishId)
      .map((o) => `${o.kind}:${o.name}=${o.pricePaise}`)
      .sort();
    return `price=${dish.pricePaise}|${opts.join(",")}`;
  }

  private write<T>(call: string, dishId: string | null, apply: () => T): StoreResult<T> {
    this.calls.push(call);
    const index = this.writes.length;
    this.writes.push(call);
    if (this.failOn(call, index)) return { ok: false, error: `${call} failed` };
    const value = apply();
    const id = dishId ?? (typeof value === "string" ? value : null);
    if (id && this.dishes.has(id)) {
      this.guestView.push(this.dishes.get(id)!.available ? this.menuFor(id) : null);
    }
    return { ok: true, value };
  }

  async loadDish(id: string) {
    this.calls.push("loadDish");
    const dish = this.dishes.get(id);
    if (!dish) return { ok: true as const, value: null };
    const options = [...this.options.values()]
      .filter((o) => o.dishId === id)
      .map((o) => ({ id: o.id, kind: o.kind, name: o.name, pricePaise: o.pricePaise, sort: o.sort }));
    return { ok: true as const, value: { dish: { ...dish }, options } };
  }

  async insertDishSoldOut(fields: DishFields) {
    return this.write("insertDish", null, () => {
      const id = `dish-${this.next++}`;
      this.dishes.set(id, { ...fields, id, available: false, photoPath: null });
      return id;
    });
  }

  async updateDish(id: string, fields: DishFields) {
    return this.write("updateDish", id, () => {
      Object.assign(this.dishes.get(id)!, fields);
      return null;
    });
  }

  async setAvailable(id: string, available: boolean) {
    return this.write(`setAvailable:${available}`, id, () => {
      this.dishes.get(id)!.available = available;
      return null;
    });
  }

  async insertOption(dishId: string, o: OptionInput) {
    return this.write(`insertOption:${o.kind}:${o.name}`, dishId, () => {
      const id = `opt-${this.next++}`;
      this.options.set(id, { id, kind: o.kind, name: o.name, pricePaise: o.pricePaise, sort: o.sort, dishId });
      return id;
    });
  }

  async updateOption(dishId: string, optionId: string, o: OptionInput) {
    return this.write(`updateOption:${o.kind}:${o.name}`, dishId, () => {
      Object.assign(this.options.get(optionId)!, { kind: o.kind, name: o.name, pricePaise: o.pricePaise, sort: o.sort });
      return null;
    });
  }

  async deleteOption(dishId: string, optionId: string) {
    const o = this.options.get(optionId)!;
    return this.write(`deleteOption:${o.kind}:${o.name}`, dishId, () => {
      this.options.delete(optionId);
      return null;
    });
  }
}

const fields: DishFields = {
  name: "Paneer tikka",
  description: "Smoky paneer",
  pricePaise: 26000,
  isVeg: true,
  categoryId: "cat-1",
  stationId: "st-1",
};

const opt = (kind: OptionInput["kind"], name: string, pricePaise: number, sort: number, id: string | null = null): OptionInput => ({
  id, kind, name, pricePaise, sort,
});

function photoStep(log: string[], result: Awaited<ReturnType<PhotoStep>> = { ok: true }): PhotoStep {
  return async (dishId, oldPath) => {
    log.push(`photo:${dishId}:${oldPath ?? "none"}`);
    return result;
  };
}

// A dish on sale with two sizes, a spice level and an extra.
function savedDish() {
  const dish: DishRow = { ...fields, id: "dish-a", available: true, photoPath: "r/old.webp" };
  const options: OptionRow[] = [
    { id: "half", kind: "size", name: "Half", pricePaise: 26000, sort: 0 },
    { id: "full", kind: "size", name: "Full", pricePaise: 42000, sort: 1 },
    { id: "spicy", kind: "choice", name: "Spicy", pricePaise: 0, sort: 2 },
    { id: "cheese", kind: "extra", name: "Cheese", pricePaise: 3000, sort: 3 },
  ];
  return { dish, options };
}

// The edit used in several tests: new prices, a new size, a removed extra.
function priceEdit(): SaveRequest {
  return {
    dishId: "dish-a",
    fields: { ...fields, pricePaise: 28000 },
    options: [
      opt("size", "Half", 28000, 0, "half"),
      opt("size", "Full", 45000, 1, "full"),
      opt("size", "Family", 80000, 2),
      opt("choice", "Spicy", 0, 3, "spicy"),
    ],
    photo: null,
  };
}

describe("saving a new dish", () => {
  it("saves it as Sold out, then options, then makes it available, then the photo", async () => {
    const store = new FakeStore();
    const log: string[] = [];
    const outcome = await saveDish(store, {
      dishId: null,
      fields,
      options: [opt("size", "Half", 26000, 0), opt("size", "Full", 42000, 1), opt("extra", "Extra pav", 0, 2)],
      availableAfter: true,
      photo: photoStep(log),
    });

    assert.deepEqual(store.writes, [
      "insertDish",
      "insertOption:size:Half",
      "insertOption:size:Full",
      "insertOption:extra:Extra pav",
      "setAvailable:true",
    ]);
    assert.deepEqual(log, ["photo:dish-1:none"]);
    assert.equal(store.dishes.get("dish-1")!.available, true);
    assert.equal(outcome.allSaved, true);
    assert.equal(outcome.message, "Saved.");
    // Not orderable until the last option was saved.
    assert.deepEqual(store.guestView.slice(0, 4), [null, null, null, null]);
  });

  it("stays Sold out when the owner chose Sold out", async () => {
    const store = new FakeStore();
    const outcome = await saveDish(store, { dishId: null, fields, options: [], availableAfter: false, photo: null });
    assert.deepEqual(store.writes, ["insertDish"]);
    assert.equal(store.dishes.get("dish-1")!.available, false);
    assert.equal(outcome.allSaved, true);
  });

  it("saves nothing if the dish itself cannot be saved", async () => {
    const store = new FakeStore();
    store.failOn = (call) => call === "insertDish";
    const log: string[] = [];
    const outcome = await saveDish(store, {
      dishId: null, fields, options: [opt("size", "Half", 100, 0)], availableAfter: true, photo: photoStep(log),
    });
    assert.deepEqual(store.writes, ["insertDish"]);
    assert.deepEqual(log, []);
    assert.equal(outcome.dishId, null);
    assert.match(outcome.message, /^Nothing was saved\./);
  });

  it("a failure in the middle leaves it Sold out, then Try again finishes without duplicates", async () => {
    const store = new FakeStore();
    store.failOn = (call) => call === "insertOption:size:Full";
    const log: string[] = [];
    const request: SaveRequest = {
      dishId: null,
      fields,
      options: [opt("size", "Half", 26000, 0), opt("size", "Full", 42000, 1), opt("choice", "Mild", 0, 2)],
      availableAfter: true,
      photo: photoStep(log),
    };

    const first = await saveDish(store, request);
    assert.deepEqual(store.writes, ["insertDish", "insertOption:size:Half", "insertOption:size:Full"]);
    assert.deepEqual(log, [], "the photo is not tried after a failure");
    assert.equal(first.dishId, "dish-1");
    assert.equal(first.dataSaved, false);
    assert.equal(first.leftSoldOut, true);
    assert.equal(store.dishes.get("dish-1")!.available, false);
    assert.ok(store.guestView.every((v) => v === null), "a guest could never order it");
    assert.equal(
      first.message,
      'Saved: the dish details and 1 new option. Not saved: The size "Full": insertOption:size:Full failed ' +
        "1 other option change was not tried. The photo was not tried. " +
        "The dish stays Sold out until this is fixed. Press Try again.",
    );

    // Try again: the form now sends the dish id it got back.
    store.failOn = () => false;
    store.writes = [];
    assert.equal(first.availableAfter, true);
    const second = await saveDish(store, { ...request, dishId: first.dishId, availableAfter: first.availableAfter! });
    assert.deepEqual(store.writes, ["updateDish", "insertOption:size:Full", "insertOption:choice:Mild", "setAvailable:true"]);
    assert.deepEqual(log, ["photo:dish-1:none"]);
    assert.equal(second.allSaved, true);
    assert.equal(store.menuFor("dish-1"), "price=26000|choice:Mild=0,size:Full=42000,size:Half=26000");
    assert.equal(store.dishes.get("dish-1")!.available, true);
  });
});

describe("editing a dish", () => {
  it("switches to Sold out while prices change, adds and changes options before removing, then puts it back", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore(dish, options);
    const log: string[] = [];
    const outcome = await saveDish(store, { ...priceEdit(), photo: photoStep(log) });

    assert.deepEqual(store.writes, [
      "setAvailable:false",
      "updateDish",
      "insertOption:size:Family",
      "updateOption:size:Half",
      "updateOption:size:Full",
      "updateOption:choice:Spicy",
      "deleteOption:extra:Cheese",
      "setAvailable:true",
    ]);
    assert.deepEqual(log, ["photo:dish-a:r/old.webp"]);
    assert.equal(outcome.allSaved, true);
    assert.equal(store.dishes.get("dish-a")!.available, true);
  });

  it("a failure in the middle leaves it Sold out and stops before removing anything", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore(dish, options);
    store.failOn = (call) => call === "updateOption:size:Full";
    const log: string[] = [];
    const outcome = await saveDish(store, { ...priceEdit(), photo: photoStep(log) });

    assert.deepEqual(store.writes, [
      "setAvailable:false",
      "updateDish",
      "insertOption:size:Family",
      "updateOption:size:Half",
      "updateOption:size:Full",
    ]);
    assert.deepEqual(log, []);
    assert.equal(store.dishes.get("dish-a")!.available, false);
    assert.ok(store.options.has("cheese"), "old options are not removed after a failure");
    assert.equal(outcome.dataSaved, false);
    assert.equal(outcome.leftSoldOut, true);
    assert.match(outcome.message, /^Saved: the dish details, 1 new option and 1 changed option\. Not saved: The size "Full"/);
    assert.match(outcome.message, /The dish stays Sold out until this is fixed\. Press Try again\.$/);

    // Try again finishes the job and puts the old setting back, although the
    // dish is Sold out by now: the outcome remembers it was Available.
    assert.equal(outcome.availableAfter, true);
    store.failOn = () => false;
    store.writes = [];
    const again = await saveDish(store, { ...priceEdit(), availableAfter: outcome.availableAfter! });
    assert.deepEqual(store.writes, [
      "updateDish",
      "updateOption:size:Full",
      "updateOption:choice:Spicy",
      "deleteOption:extra:Cheese",
      "setAvailable:true",
    ]);
    assert.equal(again.allSaved, true);
    assert.equal(store.dishes.get("dish-a")!.available, true);
  });

  it("leaves it Sold out when the details fail", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore(dish, options);
    store.failOn = (call) => call === "updateDish";
    const outcome = await saveDish(store, priceEdit());
    assert.deepEqual(store.writes, ["setAvailable:false", "updateDish"]);
    assert.equal(store.dishes.get("dish-a")!.available, false);
    assert.equal(outcome.leftSoldOut, true);
    assert.match(outcome.message, /^Nothing was saved\. The dish details: updateDish failed$/);
  });

  it("saves nothing when it cannot first switch to Sold out", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore(dish, options);
    store.failOn = (call) => call === "setAvailable:false";
    const outcome = await saveDish(store, priceEdit());
    assert.deepEqual(store.writes, ["setAvailable:false"]);
    assert.equal(store.dishes.get("dish-a")!.pricePaise, 26000);
    assert.equal(store.dishes.get("dish-a")!.available, true);
    assert.equal(outcome.leftSoldOut, false);
    assert.match(outcome.message, /^Nothing was saved\./);
  });

  it("does not switch to Sold out when no price or size changes", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore(dish, options);
    const outcome = await saveDish(store, {
      dishId: "dish-a",
      fields: { ...fields, name: "Paneer tikka (new)", description: "Now smokier" },
      options: [
        opt("size", "Half", 26000, 0, "half"),
        opt("size", "Full", 42000, 1, "full"),
        opt("choice", "Extra spicy", 0, 2, "spicy"),
        opt("extra", "Cheese", 3000, 3, "cheese"),
        opt("choice", "Mild", 0, 4),
      ],
      photo: null,
    });
    assert.deepEqual(store.writes, ["updateDish", "insertOption:choice:Mild", "updateOption:choice:Extra spicy"]);
    assert.equal(store.dishes.get("dish-a")!.available, true);
    assert.equal(outcome.allSaved, true);
  });

  it("keeps a Sold out dish Sold out", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore({ ...dish, available: false }, options);
    const outcome = await saveDish(store, priceEdit());
    assert.ok(!store.writes.some((w) => w.startsWith("setAvailable")));
    assert.equal(store.dishes.get("dish-a")!.available, false);
    assert.equal(outcome.allSaved, true);
    assert.equal(outcome.leftSoldOut, false);
  });

  it("a photo failure alone does not keep the dish Sold out", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore(dish, options);
    const log: string[] = [];
    const outcome = await saveDish(store, {
      ...priceEdit(),
      photo: photoStep(log, { ok: false, error: "The upload stopped." }),
    });
    assert.equal(store.writes.at(-1), "setAvailable:true");
    assert.equal(log.length, 1);
    assert.equal(store.dishes.get("dish-a")!.available, true);
    assert.equal(outcome.dataSaved, true);
    assert.equal(outcome.allSaved, false);
    assert.equal(outcome.leftSoldOut, false);
    assert.equal(
      outcome.message,
      "Saved: the dish details and the options. Not saved: The photo: The upload stopped. Press Try again.",
    );
  });

  it("says so when it cannot switch the dish back to Available", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore(dish, options);
    store.failOn = (call) => call === "setAvailable:true";
    const outcome = await saveDish(store, priceEdit());
    assert.equal(store.dishes.get("dish-a")!.available, false);
    assert.equal(outcome.dataSaved, true);
    assert.equal(outcome.leftSoldOut, true);
    assert.match(outcome.message, /Switching the dish back to Available: setAvailable:true failed/);
  });

  it("whichever write fails, a guest only ever sees all old or all new prices", async () => {
    const { dish, options } = savedDish();
    const clean = new FakeStore(dish, options);
    const oldMenu = clean.menuFor("dish-a");
    await saveDish(clean, priceEdit());
    const newMenu = clean.menuFor("dish-a");
    const totalWrites = clean.writes.length;
    assert.notEqual(oldMenu, newMenu);

    for (let failAt = 0; failAt < totalWrites; failAt += 1) {
      const { dish: d, options: o } = savedDish();
      const store = new FakeStore(d, o);
      store.failOn = (_call, index) => index === failAt;
      const outcome = await saveDish(store, priceEdit());

      for (const view of store.guestView) {
        assert.ok(view === null || view === oldMenu || view === newMenu, `fail at write ${failAt}: guest saw ${view}`);
      }
      const final = store.dishes.get("dish-a")!;
      if (final.available) assert.ok([oldMenu, newMenu].includes(store.menuFor("dish-a")), `fail at write ${failAt}`);
      assert.equal(outcome.allSaved, false, `fail at write ${failAt}`);
    }
  });
});

describe("option names", () => {
  it("refuses two options of the same kind with the same name, ignoring capitals and spaces", () => {
    assert.equal(
      duplicateOptionProblem([opt("size", "Half plate", 100, 0), opt("size", "  half   PLATE ", 200, 1)]),
      'You have two sizes called "half PLATE". Give each a different name.',
    );
    assert.equal(
      duplicateOptionProblem([opt("extra", "Cheese", 0, 0), opt("extra", "cheese", 100, 1)]),
      'You have two extras called "cheese". Give each a different name.',
    );
    assert.equal(
      duplicateOptionProblem([opt("choice", "Mild", 0, 0), opt("choice", "MILD", 0, 1)]),
      'You have two spice levels called "MILD". Give each a different name.',
    );
  });

  it("allows the same name in different kinds", () => {
    assert.equal(duplicateOptionProblem([opt("size", "Large", 100, 0), opt("extra", "Large", 0, 1)]), null);
  });

  it("saveDish refuses duplicates before writing anything", async () => {
    const { dish, options } = savedDish();
    const store = new FakeStore(dish, options);
    const outcome = await saveDish(store, {
      ...priceEdit(),
      options: [opt("size", "Half", 100, 0, "half"), opt("size", "HALF", 200, 1)],
    });
    assert.deepEqual(store.writes, []);
    assert.equal(outcome.allSaved, false);
    assert.match(outcome.message, /two sizes called "HALF"/);
  });
});

describe("planOptionChanges", () => {
  const existing: OptionRow[] = [
    { id: "a", kind: "size", name: "Half", pricePaise: 100, sort: 0 },
    { id: "b", kind: "extra", name: "Cheese", pricePaise: 0, sort: 1 },
  ];

  it("refuses an option id that is not on this dish", () => {
    const result = planOptionChanges(existing, [opt("size", "Half", 100, 0, "someone-else")]);
    assert.equal(result.ok, false);
  });

  it("matches a new option to a saved one with the same kind and name", () => {
    const result = planOptionChanges(existing, [opt("size", "half", 150, 0), opt("extra", "Cheese", 0, 1, "b")]);
    assert.ok(result.ok);
    assert.deepEqual(result.plan.inserts, []);
    assert.deepEqual(result.plan.deletes, []);
    assert.deepEqual(result.plan.updates.map((u) => [u.option.id, u.option.name, u.option.pricePaise]), [["a", "half", 150]]);
  });

  it("skips unchanged options", () => {
    const result = planOptionChanges(existing, [opt("size", "Half", 100, 0, "a"), opt("extra", "Cheese", 0, 1, "b")]);
    assert.ok(result.ok);
    assert.deepEqual(result.plan, { inserts: [], updates: [], deletes: [] });
  });
});
