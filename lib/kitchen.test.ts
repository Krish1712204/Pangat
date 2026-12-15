import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { waitingFor } from "./counter-logic.ts";
import {
  ALL_STATIONS,
  LATE_MIN,
  VERY_LATE_MIN,
  columns,
  cookTogether,
  forStation,
  minutesSince,
  movedElsewhere,
  newTicketAlert,
  pickStation,
  sortTickets,
  timeLevel,
  type Ticket,
} from "./kitchen-logic.ts";
import { clockOffset, serverTime } from "./server-clock.ts";

const HOT = "station-hot";
const DRINKS = "station-drinks";
const BASE = Date.parse("2026-12-15T12:00:00Z");
const MIN = 60_000;

let next = 0;
function ticket(over: Partial<Ticket> = {}): Ticket {
  next += 1;
  return {
    id: `kot-${next}`,
    kotNo: 200 + next,
    status: "new",
    stationId: HOT,
    stationName: "Hot kitchen",
    tableLabel: "Table 1",
    orderNo: 100 + next,
    orderedAt: new Date(BASE).toISOString(),
    note: "",
    lines: [],
    ...over,
  };
}
const at = (minutes: number) => new Date(BASE + minutes * MIN).toISOString();

describe("ticket order", () => {
  it("oldest order first", () => {
    const late = ticket({ orderedAt: at(10) });
    const early = ticket({ orderedAt: at(1) });
    const middle = ticket({ orderedAt: at(5) });
    assert.deepEqual(sortTickets([late, early, middle]).map((t) => t.id), [early.id, middle.id, late.id]);
  });

  it("same time: the lower KOT number first", () => {
    const b = ticket({ kotNo: 302, orderedAt: at(3) });
    const a = ticket({ kotNo: 301, orderedAt: at(3) });
    assert.deepEqual(sortTickets([b, a]).map((t) => t.kotNo), [301, 302]);
  });

  it("splits into New, Cooking and Ready, each oldest first", () => {
    const n2 = ticket({ status: "new", orderedAt: at(4) });
    const r1 = ticket({ status: "ready", orderedAt: at(0) });
    const n1 = ticket({ status: "new", orderedAt: at(2) });
    const c1 = ticket({ status: "cooking", orderedAt: at(1) });
    const cols = columns([n2, r1, n1, c1]);
    assert.deepEqual(cols.new.map((t) => t.id), [n1.id, n2.id]);
    assert.deepEqual(cols.cooking.map((t) => t.id), [c1.id]);
    assert.deepEqual(cols.ready.map((t) => t.id), [r1.id]);
  });

  it("does not change the list it was given", () => {
    const list = [ticket({ orderedAt: at(9) }), ticket({ orderedAt: at(1) })];
    const before = list.map((t) => t.id);
    sortTickets(list);
    assert.deepEqual(list.map((t) => t.id), before);
  });
});

describe("cook together", () => {
  it("adds up the same dish across New and Cooking tickets", () => {
    const totals = cookTogether([
      ticket({ status: "new", stationId: DRINKS, lines: [{ name: "Solkadhi", options: "", qty: 3 }] }),
      ticket({ status: "cooking", stationId: DRINKS, lines: [{ name: "Solkadhi", options: "", qty: 2 }] }),
      ticket({ status: "new", stationId: DRINKS, lines: [{ name: "Solkadhi", options: "", qty: 1 }] }),
    ]);
    assert.deepEqual(totals, [{ name: "Solkadhi", options: "", qty: 6, notes: [] }]);
  });

  it("keeps different options apart", () => {
    const totals = cookTogether([
      ticket({ lines: [{ name: "Paneer tikka", options: "Full, 10 pieces, Spicy", qty: 2 }] }),
      ticket({ lines: [{ name: "Paneer tikka", options: "Half, 5 pieces, Mild", qty: 1 }] }),
      ticket({ lines: [{ name: "Paneer tikka", options: "Full, 10 pieces, Spicy", qty: 1 }] }),
    ]);
    assert.deepEqual(
      totals.map((t) => [t.name, t.options, t.qty]),
      [
        ["Paneer tikka", "Full, 10 pieces, Spicy", 3],
        ["Paneer tikka", "Half, 5 pieces, Mild", 1],
      ],
    );
  });

  it("leaves out Ready tickets: they are cooked", () => {
    const totals = cookTogether([
      ticket({ status: "ready", lines: [{ name: "Misal pav", options: "Spicy", qty: 4 }] }),
      ticket({ status: "new", lines: [{ name: "Misal pav", options: "Spicy", qty: 1 }] }),
    ]);
    assert.deepEqual(totals.map((t) => t.qty), [1]);
  });

  it("biggest count first, then by name", () => {
    const totals = cookTogether([
      ticket({
        lines: [
          { name: "Butter naan", options: "", qty: 2 },
          { name: "Jowar bhakri", options: "", qty: 5 },
          { name: "Bharli vangi", options: "", qty: 2 },
        ],
      }),
    ]);
    assert.deepEqual(totals.map((t) => t.name), ["Jowar bhakri", "Bharli vangi", "Butter naan"]);
  });

  it("nothing to cook: an empty list", () => {
    assert.deepEqual(cookTogether([]), []);
    assert.deepEqual(cookTogether([ticket({ status: "ready", lines: [{ name: "Solkadhi", options: "", qty: 1 }] })]), []);
  });
});

describe("cook together notes", () => {
  it("shows an order's note under every dish of that order, with the table", () => {
    const totals = cookTogether([
      ticket({
        tableLabel: "Table 4",
        note: "no onion",
        lines: [
          { name: "Misal pav", options: "Spicy", qty: 2 },
          { name: "Kolhapuri chicken", options: "", qty: 1 },
        ],
      }),
      ticket({ tableLabel: "Table 2", lines: [{ name: "Misal pav", options: "Spicy", qty: 1 }] }),
    ]);
    const misal = totals.find((t) => t.name === "Misal pav")!;
    const chicken = totals.find((t) => t.name === "Kolhapuri chicken")!;
    assert.equal(misal.qty, 3);
    assert.deepEqual(misal.notes, [{ tableLabel: "Table 4", note: "no onion" }]);
    assert.deepEqual(chicken.notes, [{ tableLabel: "Table 4", note: "no onion" }]);
  });

  it("lists each table's note once, oldest order first", () => {
    const totals = cookTogether([
      ticket({ tableLabel: "Table 7", note: "less oil", orderedAt: at(6), lines: [{ name: "Veg thali", options: "", qty: 1 }] }),
      ticket({ tableLabel: "Table 4", note: "no onion", orderedAt: at(1), lines: [{ name: "Veg thali", options: "", qty: 1 }] }),
      ticket({ tableLabel: "Table 4", note: "no onion", orderedAt: at(3), lines: [{ name: "Veg thali", options: "", qty: 2 }] }),
    ]);
    assert.equal(totals[0].qty, 4);
    assert.deepEqual(totals[0].notes, [
      { tableLabel: "Table 4", note: "no onion" },
      { tableLabel: "Table 7", note: "less oil" },
    ]);
  });

  it("ignores blank notes and notes of Ready tickets", () => {
    const totals = cookTogether([
      ticket({ note: "   ", lines: [{ name: "Shrikhand", options: "", qty: 1 }] }),
      ticket({ status: "ready", note: "extra cold", lines: [{ name: "Shrikhand", options: "", qty: 1 }] }),
    ]);
    assert.deepEqual(totals, [{ name: "Shrikhand", options: "", qty: 1, notes: [] }]);
  });
});

describe("time levels", () => {
  it("the limits are 15 and 25 minutes", () => {
    assert.equal(LATE_MIN, 15);
    assert.equal(VERY_LATE_MIN, 25);
  });

  it("changes exactly at 15 and 25 minutes", () => {
    const ordered = at(0);
    const level = (ms: number) => timeLevel(minutesSince(ordered, BASE + ms));
    assert.equal(level(0), "ok");
    assert.equal(level(14 * MIN + 59_000), "ok");
    assert.equal(level(15 * MIN), "late");
    assert.equal(level(24 * MIN + 59_000), "late");
    assert.equal(level(25 * MIN), "very_late");
    assert.equal(level(90 * MIN), "very_late");
  });

  it("never shows a negative time", () => {
    assert.equal(minutesSince(at(5), BASE), 0);
  });
});

describe("server clock", () => {
  const ordered = at(0); // the guest ordered at 12:00 server time

  for (const [what, wrongBy] of [
    ["20 minutes slow", -20 * MIN],
    ["20 minutes fast", 20 * MIN],
  ] as const) {
    it(`a tablet clock ${what} still shows the right waiting time`, () => {
      // The data arrives at 12:05 server time.
      const serverAtLoad = BASE + 5 * MIN;
      const offset = clockOffset(serverAtLoad, serverAtLoad + wrongBy);
      // 12 minutes later by the tablet's own clock.
      const tabletLater = serverAtLoad + wrongBy + 12 * MIN;
      const now = serverTime(tabletLater, offset);

      assert.equal(now, BASE + 17 * MIN);
      assert.equal(minutesSince(ordered, now), 17);
      assert.equal(timeLevel(minutesSince(ordered, now)), "late");
      assert.equal(waitingFor(ordered, now), "17 min");

      // Trusting the tablet's clock would have been 20 minutes off.
      assert.notEqual(minutesSince(ordered, tabletLater), 17);
    });
  }

  it("the counter's waiting time uses the same correction", () => {
    const serverAtLoad = BASE + 2 * MIN;
    const offset = clockOffset(serverAtLoad, serverAtLoad - 20 * MIN);
    assert.equal(waitingFor(ordered, serverTime(serverAtLoad - 20 * MIN, offset)), "2 min");
  });
});

describe("station filter", () => {
  const stations = [{ id: HOT }, { id: DRINKS }];

  it("uses the saved station if it still exists", () => {
    assert.equal(pickStation(DRINKS, stations), DRINKS);
    assert.equal(pickStation(ALL_STATIONS, stations), ALL_STATIONS);
  });

  it("falls back to all stations if the saved one was deleted or is broken", () => {
    assert.equal(pickStation("station-gone", stations), ALL_STATIONS);
    assert.equal(pickStation(null, stations), ALL_STATIONS);
    assert.equal(pickStation(42, stations), ALL_STATIONS);
    assert.equal(pickStation(DRINKS, []), ALL_STATIONS);
  });

  it("shows only the chosen station's tickets", () => {
    const hot = ticket({ stationId: HOT });
    const drink = ticket({ stationId: DRINKS });
    assert.deepEqual(forStation([hot, drink], DRINKS).map((t) => t.id), [drink.id]);
    assert.deepEqual(forStation([hot, drink], ALL_STATIONS).map((t) => t.id), [hot.id, drink.id]);
  });
});

describe("new ticket sound", () => {
  it("counts only New tickets of the chosen station", () => {
    const tickets = [
      ticket({ id: "a", stationId: HOT, status: "new" }),
      ticket({ id: "b", stationId: HOT, status: "cooking" }),
      ticket({ id: "c", stationId: DRINKS, status: "new" }),
    ];
    assert.deepEqual(newTicketAlert(tickets, HOT, new Set(["a", "b", "c"])), { waiting: 1, fresh: false });
    assert.deepEqual(newTicketAlert(tickets, ALL_STATIONS, new Set(["a", "b", "c"])), { waiting: 2, fresh: false });
  });

  it("is fresh only for an unseen ticket of the chosen station", () => {
    const tickets = [ticket({ id: "a", stationId: HOT }), ticket({ id: "new-drink", stationId: DRINKS })];
    assert.deepEqual(newTicketAlert(tickets, HOT, new Set(["a"])), { waiting: 1, fresh: false });
    assert.deepEqual(newTicketAlert(tickets, DRINKS, new Set(["a"])), { waiting: 1, fresh: true });
  });

  it("stops when every ticket is started", () => {
    const tickets = [ticket({ status: "cooking" }), ticket({ status: "ready" })];
    assert.deepEqual(newTicketAlert(tickets, ALL_STATIONS, new Set()), { waiting: 0, fresh: false });
  });
});

describe("mark served countdown", () => {
  it("cancels countdowns whose ticket is no longer in Ready", () => {
    const tickets = [ticket({ id: "still-ready", status: "ready" }), ticket({ id: "cooking", status: "cooking" })];
    assert.deepEqual(movedElsewhere(["still-ready", "served-elsewhere", "cooking"], tickets), ["served-elsewhere", "cooking"]);
    assert.deepEqual(movedElsewhere([], tickets), []);
  });
});
