"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";

import {
  MAX_NOTE,
  addToCart,
  shouldEmptyCart,
  cartFingerprint,
  changeQty,
  isUuid,
  lineKey,
  priceCart,
  problemText,
  toOrderLines,
  type CartLine,
  type GuestDish,
  type GuestMenu,
} from "@/lib/guest-cart";
import {
  AUTO_RETRY_MS,
  afterSend,
  mayAutoRetry,
  readPending,
  tapPlaceOrder,
  uuidFromBytes,
  type PendingOrder,
} from "@/lib/guest-request";
import { shouldPoll } from "@/lib/guest-status";
import type { GuestOrder, GuestPage, GuestStatus, OrderAnswer } from "@/lib/guest-types";
import { formatRupees } from "@/lib/money";
import { useStored } from "@/lib/use-stored";

import { BillView, DishPhoto, OptionsSheet, Stepper, Tracker, VegMark, button, primary, stageLabel } from "./guest-ui";

// ---- Saved on the phone -----------------------------------------------------

/** updatedAt: when the guest last changed it (null: not known). */
type Cart = { lines: CartLine[]; note: string; updatedAt: number | null };
type Placed = Record<string, { lines: CartLine[]; at: number }>;

const EMPTY_CART: Cart = { lines: [], note: "", updatedAt: null };
const NO_PLACED: Placed = {};

function readLines(value: unknown): CartLine[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (l): l is CartLine =>
        !!l &&
        isUuid(l.dishId) &&
        Array.isArray(l.optionIds) &&
        l.optionIds.every(isUuid) &&
        Number.isInteger(l.qty) &&
        l.qty >= 1 &&
        l.qty <= 50,
    )
    .slice(0, 40)
    .map((l) => ({ dishId: l.dishId, optionIds: [...l.optionIds].sort(), qty: l.qty, key: lineKey(l.dishId, l.optionIds) }));
}

function readCart(value: unknown): Cart {
  const v = (value ?? {}) as { lines?: unknown; note?: unknown; updatedAt?: unknown };
  return {
    lines: readLines(v.lines),
    note: typeof v.note === "string" ? v.note.slice(0, MAX_NOTE) : "",
    updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : null,
  };
}

function readPlaced(value: unknown): Placed {
  if (!value || typeof value !== "object") return NO_PLACED;
  const out: Placed = {};
  for (const [id, entry] of Object.entries(value as Record<string, { lines?: unknown; at?: unknown }>)) {
    if (isUuid(id) && entry && typeof entry.at === "number") out[id] = { lines: readLines(entry.lines), at: entry.at };
  }
  return out;
}

// ---- Talking to our server ---------------------------------------------------

const newRequestId = () => uuidFromBytes(crypto.getRandomValues(new Uint8Array(16)));

async function post(url: string, body: unknown, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

const METHOD: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", online: "Paid online" };

type Screen = "menu" | "cart" | "orders" | "bill";
type Notice = { tone: "ok" | "warn" | "error"; text: string } | null;

export function GuestApp({ token, initial }: { token: string; initial: GuestPage }) {
  const base = `/t/${token}/api`;
  const [menu, setMenu] = useState<GuestMenu>(initial.menu);
  const [status, setStatus] = useState<GuestStatus | null>(initial.status);
  const [tablePaid, setTablePaid] = useState(initial.tablePaid);
  const [screen, setScreen] = useState<Screen>(
    initial.status?.visit === "open" && initial.status.orders.length ? "orders" : "menu",
  );
  const [notice, setNotice] = useState<Notice>(null);
  const [sheet, setSheet] = useState<GuestDish | null>(null);
  const [query, setQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [section, setSection] = useState<string>("all");
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState<string | null>(null);

  const [cart, setStoredCart] = useStored(`pangat:${token}:cart`, readCart, EMPTY_CART);
  // Every change records the time, so an old cart can be emptied later.
  const setCart = (next: Cart | ((c: Cart) => Cart)) => {
    const at = Date.now();
    setStoredCart((c) => {
      const value = typeof next === "function" ? next(c) : next;
      return value.lines.length || value.note ? { ...value, updatedAt: at } : EMPTY_CART;
    });
  };
  const [pending, setPending] = useStored<PendingOrder | null>(`pangat:${token}:pending`, readPending, null);
  const [placed, setPlaced] = useStored(`pangat:${token}:placed`, readPlaced, NO_PLACED);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const sending = useRef(false);

  const visit = status?.visit ?? "new";
  const priced = useMemo(() => priceCart(menu, cart.lines), [menu, cart.lines]);
  const locked = pending !== null;
  const qtyInCart = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of cart.lines) map.set(l.dishId, (map.get(l.dishId) ?? 0) + l.qty);
    return map;
  }, [cart.lines]);
  const pendingKey = pending ? `${pending.requestId}:${pending.tappedAt}` : null;
  const windowOver = pending?.state === "unknown" && expired === pendingKey;

  // ---- Sending the order ----

  async function sendOrder(manual: boolean) {
    if (sending.current) return;
    let attempt: PendingOrder;
    let sent: Cart;
    if (pending) {
      // A retry: the same request_id and exactly the same cart as before
      // (the cart on screen only if the saved copy cannot be read).
      const saved = readCart(pending.payload);
      attempt = { ...pending, state: "sending", tappedAt: manual ? Date.now() : pending.tappedAt };
      sent = saved.lines.length ? saved : { lines: cart.lines, note: cart.note, updatedAt: cart.updatedAt };
      if (!saved.lines.length) attempt.payload = { ...sent, total: priced.totalPaise };
    } else {
      if (!manual) return;
      const tapped = tapPlaceOrder(null, cartFingerprint(cart.lines, cart.note), Date.now(), newRequestId);
      if (tapped === "locked") return;
      sent = { lines: cart.lines, note: cart.note, updatedAt: cart.updatedAt };
      attempt = { ...tapped, payload: { ...sent, total: priced.totalPaise } };
    }
    const shownTotal = typeof (attempt.payload as { total?: unknown }).total === "number"
      ? (attempt.payload as { total: number }).total
      : priced.totalPaise;
    sending.current = true;
    setPending(attempt);
    setNotice(null);

    let answer: OrderAnswer | null = null;
    let message = "";
    let outcome: "success" | "refused" | "unknown" = "unknown";
    try {
      const response = await post(
        `${base}/order`,
        { requestId: attempt.requestId, lines: toOrderLines(sent.lines), note: sent.note, total: shownTotal },
        15_000,
      );
      if (response.status >= 500) {
        outcome = "unknown";
      } else {
        const data = (await response.json()) as OrderAnswer | { message?: string };
        if (response.ok && "result" in data) {
          answer = data;
          outcome = data.result === "placed" ? "success" : "refused";
        } else {
          outcome = "refused";
          message = ("message" in data && data.message) || "Your order could not be placed.";
        }
      }
    } catch {
      outcome = "unknown"; // no internet, timeout: we do not know
    } finally {
      sending.current = false;
    }

    setPending(afterSend(attempt, outcome));
    if (outcome === "unknown") return;

    if (!answer) {
      setNotice({ tone: "error", text: message });
      return;
    }
    if (answer.result === "placed") {
      const at = Date.now();
      setPlaced((old) => {
        const next: Placed = { [answer.orderId]: { lines: sent.lines, at } };
        for (const [id, entry] of Object.entries(old).sort((a, b) => b[1].at - a[1].at).slice(0, 29)) next[id] = entry;
        return next;
      });
      setCart(EMPTY_CART);
      setStatus(answer.status);
      setTablePaid(false);
      setScreen("orders");
      window.scrollTo(0, 0);
      return;
    }
    if (answer.result === "prices_changed") {
      setMenu(answer.menu);
      setScreen("cart");
      setNotice({ tone: "warn", text: answer.message });
      return;
    }
    if (answer.result === "unavailable") {
      const gone = new Set(answer.removed.map((r) => r.key));
      setMenu(answer.menu);
      setCart((c) => ({ ...c, lines: c.lines.filter((l) => !gone.has(l.key)) }));
      setScreen("cart");
      setNotice({ tone: "warn", text: answer.message });
      return;
    }
    if (answer.tablePaid) setTablePaid(true);
    if (answer.status !== undefined) setStatus(answer.status);
    setNotice({ tone: "error", text: answer.message });
  }

  // Retry by ourselves only for 2 minutes after the tap, and never after.
  const autoRetry = useEffectEvent(() => {
    if (navigator.onLine && mayAutoRetry(pending, Date.now())) void sendOrder(false);
  });
  useEffect(() => {
    if (!pending || pending.state !== "unknown") return;
    const left = pending.tappedAt + AUTO_RETRY_MS - Date.now();
    const key = `${pending.requestId}:${pending.tappedAt}`;
    const over = setTimeout(() => setExpired(key), Math.max(0, left));
    if (left <= 0) return () => clearTimeout(over);
    const first = setTimeout(autoRetry, 1_500);
    const every = setInterval(autoRetry, 10_000);
    window.addEventListener("online", autoRetry);
    return () => {
      clearTimeout(over);
      clearTimeout(first);
      clearInterval(every);
      window.removeEventListener("online", autoRetry);
    };
  }, [pending]);

  // ---- Refreshing the status every 5 seconds ----

  const refresh = useEffectEvent(async () => {
    if (document.visibilityState !== "visible" || sending.current) return;
    try {
      const response = await fetch(`${base}/status`, { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) return;
      const data = (await response.json()) as { status: GuestStatus | null; tablePaid: boolean };
      setStatus(data.status);
      setTablePaid(data.tablePaid);
    } catch {
      // No internet: try again on the next tick.
    }
  });
  const polling = shouldPoll(visit, true);
  useEffect(() => {
    if (!polling) return;
    const every = setInterval(() => void refresh(), 5_000);
    const onShow = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(every);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [polling]);

  // ---- Old carts ----
  // Empty a saved cart when this phone's visit has ended, or 3 hours after
  // its last change. Never while locked: its order may have reached us.
  const visitEnded = visit === "cleared";
  useEffect(() => {
    const check = () => {
      if (
        shouldEmptyCart({
          hasItems: cart.lines.length > 0 || cart.note !== "",
          updatedAt: cart.updatedAt,
          now: Date.now(),
          visitEnded,
          locked: pending !== null,
        })
      ) {
        setStoredCart(EMPTY_CART);
      }
    };
    check();
    const every = setInterval(check, 60_000);
    return () => clearInterval(every);
  }, [cart, pending, visitEnded, setStoredCart]);

  // ---- Waiter, pay, start again ----

  async function ask(kind: "waiter" | "pay") {
    setBusy(true);
    try {
      const response = await post(`${base}/request`, { kind }, 10_000);
      const data = (await response.json()) as { ok?: boolean; status?: GuestStatus | null; message?: string };
      if (data.status !== undefined) setStatus(data.status);
      setNotice(
        data.ok
          ? { tone: "ok", text: kind === "waiter" ? "A waiter is coming." : "Staff are told. Please pay at the counter." }
          : { tone: "error", text: data.message ?? "That did not reach our staff. Please try again." },
      );
    } catch {
      setNotice({ tone: "error", text: "No internet. That did not reach our staff. Please try again, or wave to them." });
    } finally {
      setBusy(false);
    }
  }

  async function forgetVisit() {
    try {
      await post(`${base}/request`, { kind: "forget" }, 10_000);
    } catch {
      // The next order starts a new visit anyway.
    }
    setStatus(null);
  }

  function putBack(orders: GuestOrder[]) {
    if (locked) return;
    let lines = cart.lines;
    const again: string[] = [];
    for (const order of orders) {
      const copy = placed[order.id];
      if (copy) {
        for (const l of copy.lines) lines = addToCart(lines, l.dishId, l.optionIds, l.qty).lines;
        continue;
      }
      // Not on this phone: dishes without choices can go back by name.
      for (const l of order.lines) {
        const dish = menu.dishes.find((d) => d.name === l.name && d.options.length === 0);
        if (dish && !l.options) lines = addToCart(lines, dish.id, [], l.qty).lines;
        else again.push(l.name);
      }
    }
    setCart((c) => ({ ...c, lines }));
    setScreen("cart");
    setNotice(
      again.length
        ? { tone: "warn", text: `Your items are back in the cart. Please add these again with your choices: ${[...new Set(again)].join(", ")}.` }
        : { tone: "ok", text: "Your items are back in the cart. Check them and place the order again." },
    );
    if (visit === "not_accepted") void forgetVisit();
  }

  // ---- Cart changes (never while an order may be on its way) ----

  function add(dish: GuestDish, optionIds: string[]) {
    if (locked) return;
    const change = addToCart(cart.lines, dish.id, optionIds);
    if (change.error) setNotice({ tone: "warn", text: change.error });
    else setCart((c) => ({ ...c, lines: change.lines }));
  }

  function step(key: string, delta: number) {
    if (locked) return;
    const change = changeQty(cart.lines, key, delta);
    if (change.error) setNotice({ tone: "warn", text: change.error });
    else setCart((c) => ({ ...c, lines: change.lines }));
  }

  // ---- What to show ----

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menu.dishes.filter(
      (d) =>
        (section === "all" || d.sectionId === section) &&
        (!vegOnly || d.isVeg) &&
        (!q || `${d.name} ${d.description}`.toLowerCase().includes(q)),
    );
  }, [menu.dishes, query, section, vegOnly]);

  const waiting = status?.orders.filter((o) => o.status === "waiting") ?? [];
  const approved = status?.orders.filter((o) => o.status === "approved") ?? [];
  const rejected = status?.orders.filter((o) => o.status === "rejected") ?? [];
  const cannotOrder = tablePaid && visit !== "open";

  const header = (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] break-words">{initial.restaurantName}</h1>
        <p className="text-mute">{initial.tableLabel}</p>
      </div>
      {visit === "open" ? (
        <button type="button" className={`${button} shrink-0`} disabled={busy || status?.waiterCalled} onClick={() => void ask("waiter")}>
          {status?.waiterCalled ? "Waiter called" : "Call waiter"}
        </button>
      ) : visit === "new" ? (
        <p className="max-w-[9rem] shrink-0 text-right text-sm text-mute">Need help? Wave to our staff.</p>
      ) : null}
    </header>
  );

  const banners = (
    <div className="grid gap-2 empty:hidden">
      {!online ? (
        <p role="status" className="rounded-[14px] bg-soft px-4 py-3">
          <b>No internet.</b> Your cart is saved on this phone.
        </p>
      ) : null}
      {notice ? (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-[14px] border-l-4 bg-soft px-4 py-3 ${
            notice.tone === "ok" ? "border-veg" : notice.tone === "warn" ? "border-haldi" : "border-non"
          }`}
        >
          <p className="flex-1">{notice.text}</p>
          <button type="button" onClick={() => setNotice(null)} aria-label="Hide this message" className="-my-2 min-h-11 px-2">
            ✕
          </button>
        </div>
      ) : null}
      {cannotOrder ? (
        <p role="status" className="rounded-[14px] bg-haldi px-4 py-3 text-[#2b0c18]">
          This table&apos;s bill is already paid. Please ask our staff to clear the table before ordering.
        </p>
      ) : null}
    </div>
  );

  const pendingBanner = pending ? (
    <div role="status" className="rounded-2xl bg-haldi px-4 py-3 text-[#2b0c18]">
      {pending.state === "sending" ? (
        <p className="font-bold">Sending your order…</p>
      ) : windowOver ? (
        <>
          <p className="font-bold">We are not sure your order reached us.</p>
          <p className="mt-1">Press Try again: it cannot be ordered twice. You can also ask our staff, they can see every order.</p>
        </>
      ) : (
        <>
          <p className="font-bold">Checking your order…</p>
          <p className="mt-1">The internet dropped. We will try again by ourselves for up to 2 minutes. Please keep this page open.</p>
        </>
      )}
      {pending.state === "unknown" ? (
        <button
          type="button"
          className="mt-2 min-h-11 rounded-[10px] border border-[#2b0c18] bg-[#2b0c18] px-4 font-bold text-white"
          onClick={() => void sendOrder(true)}
        >
          Try again
        </button>
      ) : null}
    </div>
  ) : null;

  // ---- Whole-page states ----

  if (visit === "paid" && status) {
    return (
      <Page header={header} banners={banners}>
        <PaidSummary status={status} />
        <p className="mt-4 text-mute">Thank you for eating with us.</p>
      </Page>
    );
  }

  if (visit === "cleared" && status) {
    return (
      <Page
        header={header}
        banners={banners}
        footer={
          <button type="button" className={`${primary} w-full`} onClick={() => void forgetVisit()}>
            Start a new order
          </button>
        }
      >
        <h2 className="mt-4 text-[26px]">Your visit has ended. Thank you!</h2>
        <p className="mt-1 text-mute">This table was cleared by our staff.</p>
        {status.paid ? <PaidSummary status={status} /> : null}
      </Page>
    );
  }

  if (visit === "not_accepted" && status) {
    return (
      <Page
        header={header}
        banners={banners}
        footer={
          <button type="button" className={`${primary} w-full`} disabled={locked} onClick={() => putBack(rejected)}>
            Put items back in cart
          </button>
        }
      >
        <div className="mt-4 rounded-[14px] border border-line p-4">
          <h2 className="text-2xl">Order not accepted</h2>
          <p className="mt-1.5 text-mute">
            Staff could not match the code, so nothing was ordered. Your items are safe: put them back in your cart and send them again.
          </p>
          {rejected.map((order) => (
            <OrderLines key={order.id} order={order} />
          ))}
        </div>
        <button type="button" className={`${button} mt-3`} onClick={() => void forgetVisit()}>
          Back to the menu
        </button>
      </Page>
    );
  }

  // ---- Screens ----

  if (screen === "cart") {
    return (
      <Page
        header={header}
        banners={banners}
        footer={
          priced.lines.length ? (
            <button
              type="button"
              className={`${primary} w-full`}
              disabled={locked || cannotOrder || priced.problems.length > 0 || priced.count === 0}
              onClick={() => void sendOrder(true)}
            >
              {pending?.state === "sending" ? "Sending…" : `Place order, ${formatRupees(priced.totalPaise)}`}
            </button>
          ) : null
        }
      >
        <button type="button" className={`${button} mt-4`} onClick={() => setScreen("menu")}>
          Back to menu
        </button>
        <h2 className="mt-3.5 mb-1.5 text-[26px]">Your cart</h2>
        {pendingBanner}
        {priced.lines.length ? (
          <>
            {priced.lines.map((p) => (
              <div key={p.line.key} className="flex items-center justify-between gap-3 border-b border-line py-2.5">
                <span className="min-w-0 flex-1">
                  <b>{p.name}</b>
                  {p.options ? <small className="block text-[13px] text-mute">{p.options}</small> : null}
                  {p.problem ? (
                    <span className="block text-sm text-non">This dish {problemText(p)}.</span>
                  ) : (
                    <span className="block tabular-nums">{formatRupees(p.totalPaise)}</span>
                  )}
                </span>
                {p.problem ? (
                  <button type="button" className={button} disabled={locked} onClick={() => step(p.line.key, -p.line.qty)}>
                    Remove
                  </button>
                ) : (
                  <Stepper
                    qty={p.line.qty}
                    name={p.name}
                    disabled={locked}
                    onLess={() => step(p.line.key, -1)}
                    onMore={() => step(p.line.key, 1)}
                  />
                )}
              </div>
            ))}
            <label className="mt-3.5 block text-mute">
              Note for the kitchen
              <textarea
                rows={2}
                maxLength={MAX_NOTE}
                placeholder="Example: less salt"
                value={cart.note}
                readOnly={locked}
                onChange={(e) => setCart((c) => ({ ...c, note: e.target.value }))}
                className="mt-1 block w-full rounded-[10px] border border-line bg-bg px-3 py-2 text-base text-ink"
              />
            </label>
            <p className="mt-2.5 text-mute">GST is added on the final bill.</p>
          </>
        ) : (
          <p className="text-mute">Your cart is empty. Add a dish from the menu.</p>
        )}
      </Page>
    );
  }

  if (screen === "orders") {
    return (
      <Page
        header={header}
        banners={banners}
        footer={
          approved.length ? (
            <button type="button" className={`${primary} w-full`} onClick={() => setScreen("bill")}>
              View bill and pay
            </button>
          ) : null
        }
      >
        <div className="mt-4 flex items-center justify-between gap-3">
          <h2 className="text-[26px]">{initial.tableLabel} orders</h2>
          <button type="button" className={button} onClick={() => setScreen("menu")}>
            Add items
          </button>
        </div>
        {pendingBanner}
        {status?.orders.length ? (
          status.orders.map((order) =>
            order.status === "waiting" ? (
              <div key={order.id} className="mt-3">
                <div className="my-4 rounded-[18px] bg-haldi px-2.5 pt-5 pb-3 text-center font-display text-[68px] leading-none font-bold tracking-[0.08em] text-[#2b0c18]">
                  {order.code}
                </div>
                <p>
                  <b>Show this code to our staff.</b> They check it, then the kitchen starts order {order.no}.
                </p>
                <OrderLines order={order} />
              </div>
            ) : order.status === "rejected" ? (
              <div key={order.id} className="mt-3 rounded-[14px] border border-line p-3.5">
                <h3 className="text-xl">Order {order.no} was not accepted</h3>
                <p className="mt-1.5 mb-2.5 text-mute">Staff could not match the code. Your items are safe, you can send them again.</p>
                <button type="button" className={button} disabled={locked} onClick={() => putBack([order])}>
                  Put items back in cart
                </button>
              </div>
            ) : (
              <div key={order.id} className="mt-3 rounded-[14px] border border-line p-3.5">
                <h3 className="text-xl">Order {order.no}</h3>
                <Tracker stage={order.stage} />
                {order.lines.map((l, i) => (
                  <div key={i} className="flex justify-between gap-3 py-1">
                    <span>
                      {l.qty} × {l.name}
                      {l.options ? <small className="block text-[13px] text-mute">{l.options}</small> : null}
                    </span>
                    {l.stage ? <span className="text-mute">{stageLabel(l.stage)}</span> : null}
                  </div>
                ))}
              </div>
            ),
          )
        ) : (
          <p className="mt-3 text-mute">No orders yet.</p>
        )}
      </Page>
    );
  }

  if (screen === "bill") {
    return (
      <Page
        header={header}
        banners={banners}
        footer={
          <button
            type="button"
            className={`${button} w-full`}
            disabled={busy || waiting.length > 0 || !!status?.payRequested || !approved.length}
            onClick={() => void ask("pay")}
          >
            Pay at counter
          </button>
        }
      >
        <button type="button" className={`${button} mt-4`} onClick={() => setScreen("orders")}>
          Back to orders
        </button>
        <h2 className="mt-3.5 mb-2 text-[26px]">Your bill</h2>
        {status?.bill ? <BillView bill={status.bill} /> : <p className="text-mute">Nothing to pay yet. Your bill starts when staff accept your order.</p>}
        {waiting.length ? (
          <p className="mt-2.5 text-mute">An order is still waiting for staff. You can pay after it is checked.</p>
        ) : status?.payRequested ? (
          <p className="mt-2.5">
            <b>Staff are told.</b> Please pay at the counter.
          </p>
        ) : null}
      </Page>
    );
  }

  // Menu
  const shownSections = menu.sections.filter((s) => filtered.some((d) => d.sectionId === s.id));
  return (
    <Page
      header={header}
      banners={banners}
      footer={
        priced.count ? (
          <button type="button" className={`${primary} w-full`} onClick={() => setScreen("cart")}>
            View cart, {priced.count} item{priced.count > 1 ? "s" : ""}, {formatRupees(priced.totalPaise)}
          </button>
        ) : status?.orders.length ? (
          <button type="button" className={`${button} w-full`} onClick={() => setScreen("orders")}>
            See my order
          </button>
        ) : null
      }
    >
      {pending ? <div className="mt-3">{pendingBanner}</div> : null}
      <div className="mt-3 flex items-center gap-2.5">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search dishes"
          aria-label="Search dishes"
          className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-line bg-bg px-3 text-base text-ink"
        />
        <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            role="switch"
            checked={vegOnly}
            onChange={(e) => setVegOnly(e.target.checked)}
            className="relative m-0 h-[26px] w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-line after:absolute after:top-[2px] after:left-[2px] after:size-5 after:rounded-full after:bg-white after:transition-[left] after:content-[''] checked:bg-veg checked:after:left-[22px]"
          />
          Veg
        </label>
      </div>
      <div className="-mx-4 my-3 flex gap-2 overflow-x-auto px-4 py-0.5">
        {[{ id: "all", name: "All" }, ...menu.sections].map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={section === s.id}
            onClick={() => setSection(s.id)}
            className="min-h-11 shrink-0 rounded-full border border-line px-3.5 aria-pressed:bg-ink aria-pressed:text-bg"
          >
            {s.name}
          </button>
        ))}
      </div>

      {shownSections.length ? (
        shownSections.map((s) => (
          <section key={s.id} aria-labelledby={`s-${s.id}`}>
            <h2 id={`s-${s.id}`} className="mt-4 text-[22px]">
              {s.name}
            </h2>
            {filtered
              .filter((d) => d.sectionId === s.id)
              .map((dish) => {
                const inCart = qtyInCart.get(dish.id) ?? 0;
                const hasChoices = dish.options.length > 0;
                const sizes = dish.options.filter((o) => o.kind === "size");
                const price = sizes.length ? Math.min(...sizes.map((o) => o.pricePaise)) : dish.pricePaise;
                return (
                  <div
                    key={dish.id}
                    className={`grid grid-cols-[88px_1fr] gap-3 border-b border-line py-3 [contain-intrinsic-size:auto_112px] [content-visibility:auto] ${dish.available ? "" : "opacity-55"}`}
                  >
                    <DishPhoto src={dish.photo} />
                    <div className="min-w-0">
                      <h3 className="text-lg">
                        <VegMark veg={dish.isVeg} />
                        {dish.name}
                      </h3>
                      {dish.description ? <p className="leading-[1.3] text-mute">{dish.description}</p> : null}
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <b className="tabular-nums">
                          {sizes.length > 1 ? "From " : ""}
                          {formatRupees(price)}
                        </b>
                        {!dish.available ? (
                          <span className="text-mute">Sold out</span>
                        ) : inCart && !hasChoices ? (
                          <Stepper
                            qty={inCart}
                            name={dish.name}
                            disabled={locked || cannotOrder}
                            onLess={() => step(lineKey(dish.id, []), -1)}
                            onMore={() => step(lineKey(dish.id, []), 1)}
                          />
                        ) : (
                          <button
                            type="button"
                            className={button}
                            disabled={locked || cannotOrder}
                            aria-label={`Add ${dish.name}`}
                            onClick={() => (hasChoices ? setSheet(dish) : add(dish, []))}
                          >
                            {hasChoices && inCart ? `Add more (${inCart})` : "Add"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
          </section>
        ))
      ) : (
        <p className="py-6 text-mute">No dish matches. Try another word or turn off the veg filter.</p>
      )}

      {sheet ? (
        <OptionsSheet
          dish={sheet}
          onClose={() => setSheet(null)}
          onAdd={(ids) => {
            add(sheet, ids);
            setSheet(null);
          }}
        />
      ) : null}
    </Page>
  );
}

function Page({
  header,
  banners,
  footer,
  children,
}: {
  header: React.ReactNode;
  banners: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <main className={`flex-1 px-4 pt-4 ${footer ? "pb-28" : "pb-8"}`}>
        {header}
        <div className="mt-3">{banners}</div>
        {children}
      </main>
      {footer ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-bg">
          <div className="mx-auto max-w-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        </div>
      ) : null}
    </div>
  );
}

function OrderLines({ order }: { order: GuestOrder }) {
  return (
    <div className="mt-2">
      {order.lines.map((l, i) => (
        <div key={i} className="py-1">
          {l.qty} × {l.name}
          {l.options ? <small className="block text-[13px] text-mute">{l.options}</small> : null}
        </div>
      ))}
    </div>
  );
}

function PaidSummary({ status }: { status: GuestStatus }) {
  return (
    <>
      <div className="pt-6 pb-3 text-center">
        <svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true" className="mx-auto">
          <circle cx="46" cy="46" r="46" fill="#f4b62c" />
          <path d="M26 48l14 14 27-30" stroke="#2b0c18" strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h2 className="mt-3 text-[30px]">{status.bill ? `${formatRupees(status.bill.totalPaise)} paid` : "Paid"}</h2>
        {status.paid ? (
          <p className="text-mute">
            {METHOD[status.paid.method] ?? status.paid.method}, invoice {status.paid.invoiceNo}
          </p>
        ) : null}
      </div>
      {status.bill ? <BillView bill={status.bill} /> : null}
    </>
  );
}
