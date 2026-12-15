// The guest's cart: prices, option rules and the order lines we send.
// Used by the phone (to show prices) and by our server (to check them
// again before placing the order). The phone's total is never used to
// create an order: place_order takes prices from the database.
// No imports, so Node's test runner can load it directly.

export type GuestOptionKind = "size" | "choice" | "extra";

export type GuestOption = { id: string; kind: GuestOptionKind; name: string; pricePaise: number };

export type GuestDish = {
  id: string;
  sectionId: string;
  name: string;
  description: string;
  pricePaise: number;
  isVeg: boolean;
  available: boolean;
  photo: string | null;
  /** In menu order: sizes, spice levels and extras as the owner sorted them. */
  options: GuestOption[];
};

export type GuestMenu = {
  sections: { id: string; name: string }[];
  dishes: GuestDish[];
};

export type CartLine = { key: string; dishId: string; optionIds: string[]; qty: number };

/** Same limits as place_order and the order_items table. */
export const MAX_LINES = 40;
export const MAX_QTY = 50;
export const MAX_NOTE = 120;

export function lineKey(dishId: string, optionIds: string[]): string {
  return `${dishId}|${[...optionIds].sort().join(",")}`;
}

export type OptionProblem = "unknown" | "repeated" | "pick_size" | "one_size" | "one_choice";

/** The same rules place_order checks. */
export function optionProblem(dish: GuestDish, optionIds: string[]): OptionProblem | null {
  if (new Set(optionIds).size !== optionIds.length) return "repeated";
  const picked = optionIds.map((id) => dish.options.find((o) => o.id === id));
  if (picked.some((o) => !o)) return "unknown";
  const sizes = picked.filter((o) => o!.kind === "size").length;
  const hasSizes = dish.options.some((o) => o.kind === "size");
  if (hasSizes && sizes === 0) return "pick_size";
  if (sizes > 1) return "one_size";
  if (picked.filter((o) => o!.kind === "choice").length > 1) return "one_choice";
  return null;
}

/** A size replaces the dish price, extras are added, spice levels are free. */
export function unitPrice(dish: GuestDish, optionIds: string[]): number {
  const picked = dish.options.filter((o) => optionIds.includes(o.id));
  const size = picked.find((o) => o.kind === "size");
  const extras = picked.filter((o) => o.kind === "extra").reduce((sum, o) => sum + o.pricePaise, 0);
  return (size ? size.pricePaise : dish.pricePaise) + extras;
}

const KIND_ORDER: Record<GuestOptionKind, number> = { size: 1, choice: 2, extra: 3 };

/** "Full, Spicy, Extra pav": size, then spice level, then extras. */
export function optionsText(dish: GuestDish, optionIds: string[]): string {
  return dish.options
    .map((o, index) => ({ o, index }))
    .filter(({ o }) => optionIds.includes(o.id))
    .sort((a, b) => KIND_ORDER[a.o.kind] - KIND_ORDER[b.o.kind] || a.index - b.index)
    .map(({ o }) => o.name)
    .join(", ");
}

export type CartChange = { lines: CartLine[]; error?: string };

/** Adds a dish. The same dish with the same options joins its line. */
export function addToCart(lines: CartLine[], dishId: string, optionIds: string[], qty = 1): CartChange {
  const key = lineKey(dishId, optionIds);
  const existing = lines.find((l) => l.key === key);
  if (existing) {
    if (existing.qty + qty > MAX_QTY) {
      return { lines, error: `You can order at most ${MAX_QTY} of one dish at a time.` };
    }
    return { lines: lines.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l)) };
  }
  if (lines.length >= MAX_LINES) {
    return { lines, error: `Your cart is full (${MAX_LINES} different dishes). Place this order first.` };
  }
  return { lines: [...lines, { key, dishId, optionIds: [...optionIds].sort(), qty: Math.min(qty, MAX_QTY) }] };
}

/** One more or one less. At 0 the line goes. */
export function changeQty(lines: CartLine[], key: string, delta: number): CartChange {
  const line = lines.find((l) => l.key === key);
  if (!line) return { lines };
  const qty = line.qty + delta;
  if (qty > MAX_QTY) return { lines, error: `You can order at most ${MAX_QTY} of one dish at a time.` };
  if (qty <= 0) return { lines: lines.filter((l) => l.key !== key) };
  return { lines: lines.map((l) => (l.key === key ? { ...l, qty } : l)) };
}

export type LineProblem = "missing" | "sold_out" | "options";

export type PricedLine = {
  line: CartLine;
  dish: GuestDish | null;
  name: string;
  options: string;
  unitPaise: number;
  totalPaise: number;
  problem: LineProblem | null;
};

export type PricedCart = {
  lines: PricedLine[];
  /** Only lines without a problem count. */
  totalPaise: number;
  count: number;
  problems: PricedLine[];
};

/** Prices the cart against a menu. Lines with a problem are kept but not counted. */
export function priceCart(menu: GuestMenu, lines: CartLine[]): PricedCart {
  const byId = new Map(menu.dishes.map((d) => [d.id, d]));
  const priced = lines.map((line): PricedLine => {
    const dish = byId.get(line.dishId) ?? null;
    if (!dish) return { line, dish, name: "A dish", options: "", unitPaise: 0, totalPaise: 0, problem: "missing" };
    const problem: LineProblem | null = !dish.available ? "sold_out" : optionProblem(dish, line.optionIds) ? "options" : null;
    const unit = problem ? 0 : unitPrice(dish, line.optionIds);
    return {
      line,
      dish,
      name: dish.name,
      options: problem === "options" ? "" : optionsText(dish, line.optionIds),
      unitPaise: unit,
      totalPaise: unit * line.qty,
      problem,
    };
  });
  const ok = priced.filter((p) => !p.problem);
  return {
    lines: priced,
    totalPaise: ok.reduce((sum, p) => sum + p.totalPaise, 0),
    count: ok.reduce((sum, p) => sum + p.line.qty, 0),
    problems: priced.filter((p) => p.problem),
  };
}

export function problemText(p: PricedLine): string {
  if (p.problem === "missing") return "is no longer on the menu";
  if (p.problem === "sold_out") return "is sold out";
  return "has new choices. Please add it again";
}

/** The same cart always gives the same text, whatever order it was built in. */
export function cartFingerprint(lines: CartLine[], note: string): string {
  const parts = lines.map((l) => `${lineKey(l.dishId, l.optionIds)}x${l.qty}`).sort();
  return `${parts.join(";")}\n${note.trim()}`;
}

/** The lines place_order expects. No prices: the database has them. */
export function toOrderLines(lines: CartLine[]) {
  return lines.map((l) => ({ item: l.dishId, qty: l.qty, options: [...l.optionIds].sort() }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export type OrderRequest = {
  requestId: string;
  lines: CartLine[];
  note: string;
  /** What the phone showed. Used only to notice changed prices. */
  shownTotalPaise: number;
};

/** Checks the body of a guest's order request. Trusts nothing. */
export function readOrderRequest(body: unknown): { ok: true; order: OrderRequest } | { ok: false; error: string } {
  const bad = { ok: false as const, error: "Your cart could not be read. Please try again." };
  if (!body || typeof body !== "object") return bad;
  const b = body as Record<string, unknown>;
  if (!isUuid(b.requestId)) return bad;
  if (!Array.isArray(b.lines) || b.lines.length === 0) return { ok: false, error: "Your cart is empty." };
  if (b.lines.length > MAX_LINES) return { ok: false, error: `Your cart has more than ${MAX_LINES} dishes.` };
  if (typeof b.note !== "string" || b.note.length > MAX_NOTE * 2) return bad;
  if (typeof b.total !== "number" || !Number.isSafeInteger(b.total) || b.total < 0) return bad;

  const lines: CartLine[] = [];
  for (const raw of b.lines) {
    if (!raw || typeof raw !== "object") return bad;
    const r = raw as Record<string, unknown>;
    if (!isUuid(r.item)) return bad;
    if (typeof r.qty !== "number" || !Number.isInteger(r.qty) || r.qty < 1 || r.qty > MAX_QTY) return bad;
    if (!Array.isArray(r.options) || r.options.length > 20 || !r.options.every(isUuid)) return bad;
    const optionIds = [...(r.options as string[])].sort();
    lines.push({ key: lineKey(r.item, optionIds), dishId: r.item, optionIds, qty: r.qty });
  }
  return {
    ok: true,
    order: {
      requestId: b.requestId,
      lines,
      note: b.note.trim().slice(0, MAX_NOTE),
      shownTotalPaise: b.total,
    },
  };
}

/** A saved cart is emptied 3 hours after its last change. */
export const CART_MAX_AGE_MS = 3 * 60 * 60 * 1000;

/**
 * Should the phone empty its saved cart? Staff reuse one device for
 * "Order for guest", and guests come back on other days.
 * - Never while locked: an order for it may already have reached us.
 * - Yes when this phone's visit has ended (paid and cleared).
 * - Yes 3 hours after the last change. A cart saved before we recorded
 *   the time counts as old.
 */
export function shouldEmptyCart(input: {
  hasItems: boolean;
  updatedAt: number | null;
  now: number;
  visitEnded: boolean;
  locked: boolean;
}): boolean {
  if (input.locked || !input.hasItems) return false;
  if (input.visitEnded) return true;
  if (input.updatedAt === null) return true;
  return input.now - input.updatedAt >= CART_MAX_AGE_MS;
}
