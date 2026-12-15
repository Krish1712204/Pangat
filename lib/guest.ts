import "server-only";

import { io } from "next/cache";

import {
  isUuid,
  priceCart,
  problemText,
  readOrderRequest,
  toOrderLines,
  type GuestMenu,
  type GuestOptionKind,
} from "@/lib/guest-cart";
import { kotStage, orderStage, placeOrderError, visitState, type KotStatus, type OrderStatus } from "@/lib/guest-status";
import type { GuestBill, GuestOrder, GuestPage, GuestStatus, OrderAnswer } from "@/lib/guest-types";
import { createAdminClient } from "@/lib/supabase/admin";

// ALL database work for guest pages. CLAUDE.md rule 5: the secret key is
// used only here and in lib/staff-admin.ts.
// - The restaurant and table come ONLY from the QR token.
// - A visit (table_sessions row) is shown only when the phone's cookie holds
//   its id AND it belongs to this token's table.
// - Prices come from the database: place_order and calc_bill. The phone's
//   total is only compared, never used.
// - Orders and visits change only through place_order and guest_request.

type Admin = ReturnType<typeof createAdminClient>;
type Table = { id: string; label: string; restaurantId: string; restaurantName: string };

const VISIT_HOURS = 12;

/** The visit cookie: one per table token, sent only to that table's pages. */
export function visitCookie(token: string, secure: boolean) {
  return {
    name: `pangat_visit_${token.replace(/-/g, "")}`,
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure,
      path: `/t/${token}`,
      maxAge: VISIT_HOURS * 60 * 60,
    },
  };
}

function log(where: string, error: { code?: string; message?: string } | null) {
  console.error(`[guest] ${where} failed:`, error?.code || "no code");
}

async function findTable(admin: Admin, token: string): Promise<Table | null> {
  if (!isUuid(token)) return null;
  const { data, error } = await admin
    .from("dining_tables")
    .select("id, label, restaurant_id, restaurants(name)")
    .eq("qr_token", token)
    .maybeSingle();
  if (error) {
    log("find table", error);
    throw new Error("database");
  }
  if (!data) return null;
  const row = data as unknown as { id: string; label: string; restaurant_id: string; restaurants: { name: string } | null };
  return { id: row.id, label: row.label, restaurantId: row.restaurant_id, restaurantName: row.restaurants?.name ?? "" };
}

async function loadMenu(admin: Admin, restaurantId: string): Promise<GuestMenu> {
  const [sections, items] = await Promise.all([
    admin.from("categories").select("id, name, sort").eq("restaurant_id", restaurantId),
    admin
      .from("menu_items")
      .select("id, category_id, name, description, price_paise, is_veg, available, photo_path, sort, item_options(id, kind, name, price_paise, sort)")
      .eq("restaurant_id", restaurantId)
      .eq("archived", false),
  ]);
  if (sections.error || items.error) {
    log("load menu", sections.error ?? items.error);
    throw new Error("database");
  }

  type Item = {
    id: string;
    category_id: string;
    name: string;
    description: string;
    price_paise: number;
    is_veg: boolean;
    available: boolean;
    photo_path: string | null;
    sort: number;
    item_options: { id: string; kind: GuestOptionKind; name: string; price_paise: number; sort: number }[] | null;
  };
  const bySort = <T extends { sort: number; name: string }>(a: T, b: T) => a.sort - b.sort || a.name.localeCompare(b.name);
  const storage = admin.storage.from("menu-photos");

  const dishes = ((items.data ?? []) as unknown as Item[]).sort(bySort).map((d) => ({
    id: d.id,
    sectionId: d.category_id,
    name: d.name,
    description: d.description,
    pricePaise: d.price_paise,
    isVeg: d.is_veg,
    available: d.available,
    photo: d.photo_path ? storage.getPublicUrl(d.photo_path).data.publicUrl : null,
    options: [...(d.item_options ?? [])]
      .sort(bySort)
      .map((o) => ({ id: o.id, kind: o.kind, name: o.name, pricePaise: o.price_paise })),
  }));
  const used = new Set(dishes.map((d) => d.sectionId));
  return {
    sections: ((sections.data ?? []) as { id: string; name: string; sort: number }[])
      .sort(bySort)
      .filter((s) => used.has(s.id))
      .map((s) => ({ id: s.id, name: s.name })),
    dishes,
  };
}

/** Is an open visit at this table already paid? (For phones without a visit.) */
async function tableIsPaid(admin: Admin, table: Table): Promise<boolean> {
  const { data, error } = await admin
    .from("table_sessions")
    .select("id, bills(id)")
    .eq("table_id", table.id)
    .eq("status", "open")
    .maybeSingle();
  if (error) {
    log("check table paid", error);
    return false;
  }
  const row = data as unknown as { bills: { id: string }[] | { id: string } | null } | null;
  return !!row && (Array.isArray(row.bills) ? row.bills.length > 0 : !!row.bills);
}

async function readStatus(admin: Admin, table: Table, sessionId: string | undefined): Promise<GuestStatus | null> {
  if (!isUuid(sessionId)) return null;
  const { data: session, error } = await admin
    .from("table_sessions")
    .select("id, status, discount_percent, waiter_called, pay_requested")
    .eq("id", sessionId)
    .eq("table_id", table.id) // the cookie's visit must be at THIS table
    .maybeSingle();
  if (error) {
    log("read visit", error);
    throw new Error("database");
  }
  if (!session) return null;
  const s = session as { id: string; status: "open" | "closed"; discount_percent: number; waiter_called: boolean; pay_requested: boolean };

  const [orders, bill] = await Promise.all([
    admin
      .from("orders")
      .select("id, order_no, code, status, created_at, order_items(name, options_text, qty, unit_paise, station_id), kots(station_id, status)")
      .eq("session_id", s.id)
      .order("created_at", { ascending: false }),
    admin
      .from("bills")
      .select("invoice_no, method, subtotal_paise, discount_paise, gst_rate, cgst_paise, sgst_paise, round_off_paise, total_paise")
      .eq("session_id", s.id)
      .maybeSingle(),
  ]);
  if (orders.error || bill.error) {
    log("read orders", orders.error ?? bill.error);
    throw new Error("database");
  }

  type OrderRow = {
    id: string;
    order_no: number;
    code: string;
    status: OrderStatus;
    order_items: { name: string; options_text: string; qty: number; unit_paise: number; station_id: string }[];
    kots: { station_id: string; status: KotStatus }[];
  };
  const rows = (orders.data ?? []) as unknown as OrderRow[];
  const guestOrders: GuestOrder[] = rows.map((o) => {
    const kotByStation = new Map(o.kots.map((k) => [k.station_id, k.status]));
    return {
      id: o.id,
      no: o.order_no,
      status: o.status,
      stage: orderStage(o.status, o.kots.map((k) => k.status)),
      code: o.status === "waiting" ? o.code : null,
      lines: o.order_items.map((i) => {
        const kot = kotByStation.get(i.station_id);
        return { name: i.name, options: i.options_text, qty: i.qty, stage: o.status === "approved" && kot ? kotStage(kot) : null };
      }),
    };
  });

  // The running bill: only approved orders count (same as calc_bill).
  const grouped = new Map<string, { name: string; options: string; qty: number; totalPaise: number }>();
  for (const o of rows.filter((r) => r.status === "approved")) {
    for (const i of o.order_items) {
      const key = `${i.name}\n${i.options_text}\n${i.unit_paise}`;
      const line = grouped.get(key) ?? { name: i.name, options: i.options_text, qty: 0, totalPaise: 0 };
      line.qty += i.qty;
      line.totalPaise += i.qty * i.unit_paise;
      grouped.set(key, line);
    }
  }

  const billRow = bill.data as
    | {
        invoice_no: string;
        method: string;
        subtotal_paise: number;
        discount_paise: number;
        gst_rate: number | string;
        cgst_paise: number;
        sgst_paise: number;
        round_off_paise: number;
        total_paise: number;
      }
    | null;

  let guestBill: GuestBill | null = null;
  if (billRow) {
    guestBill = {
      lines: [...grouped.values()],
      subtotalPaise: billRow.subtotal_paise,
      discountPaise: billRow.discount_paise,
      discountPercent: s.discount_percent,
      gstRate: Number(billRow.gst_rate),
      cgstPaise: billRow.cgst_paise,
      sgstPaise: billRow.sgst_paise,
      roundOffPaise: billRow.round_off_paise,
      totalPaise: billRow.total_paise,
    };
  } else if (grouped.size) {
    const calc = await admin.rpc("calc_bill", { p_session: s.id }).single();
    if (calc.error) {
      log("calc bill", calc.error);
      throw new Error("database");
    }
    const c = calc.data as { subtotal: number; discount: number; gst_rate: number | string; cgst: number; sgst: number; round_off: number; total: number };
    guestBill = {
      lines: [...grouped.values()],
      subtotalPaise: c.subtotal,
      discountPaise: c.discount,
      discountPercent: s.discount_percent,
      gstRate: Number(c.gst_rate),
      cgstPaise: c.cgst,
      sgstPaise: c.sgst,
      roundOffPaise: c.round_off,
      totalPaise: c.total,
    };
  }

  return {
    visit: visitState({ status: s.status, hasBill: !!billRow }),
    orders: guestOrders,
    bill: guestBill,
    waiterCalled: s.waiter_called,
    payRequested: s.pay_requested,
    paid: billRow ? { method: billRow.method, invoiceNo: billRow.invoice_no } : null,
  };
}

// ---- What the pages and API routes call -------------------------------------

export type Loaded<T> = { kind: "ok"; value: T } | { kind: "bad_qr" } | { kind: "error" };

export async function getGuestPage(token: string, sessionId: string | undefined): Promise<Loaded<GuestPage>> {
  await io(); // database work happens per request, never while prerendering
  try {
    const admin = createAdminClient();
    const table = await findTable(admin, token);
    if (!table) return { kind: "bad_qr" };
    const [menu, status] = await Promise.all([loadMenu(admin, table.restaurantId), readStatus(admin, table, sessionId)]);
    const tablePaid = !status || status.visit === "cleared" || status.visit === "not_accepted" ? await tableIsPaid(admin, table) : false;
    return {
      kind: "ok",
      value: { restaurantName: table.restaurantName, tableLabel: table.label, menu, tablePaid, status },
    };
  } catch {
    return { kind: "error" };
  }
}

export async function getGuestStatus(
  token: string,
  sessionId: string | undefined,
): Promise<Loaded<{ status: GuestStatus | null; tablePaid: boolean }>> {
  try {
    const admin = createAdminClient();
    const table = await findTable(admin, token);
    if (!table) return { kind: "bad_qr" };
    const status = await readStatus(admin, table, sessionId);
    const tablePaid = !status || status.visit === "cleared" || status.visit === "not_accepted" ? await tableIsPaid(admin, table) : false;
    return { kind: "ok", value: { status, tablePaid } };
  } catch {
    return { kind: "error" };
  }
}

/** "unknown": we cannot tell if the order was placed. The phone keeps its request_id and may retry. */
export type PlaceResult =
  | { kind: "answer"; answer: OrderAnswer; sessionId?: string }
  | { kind: "bad_qr" }
  | { kind: "invalid"; message: string }
  | { kind: "unknown" };

function unavailableAnswer(menu: GuestMenu, lines: Parameters<typeof priceCart>[1], dishName: string | null): OrderAnswer {
  const priced = priceCart(menu, lines);
  let problems = priced.problems;
  if (!problems.length && dishName) {
    // The database noticed first: find the dish by name.
    problems = priced.lines.filter((p) => p.name === dishName);
  }
  const removed = problems.map((p) => ({ key: p.line.key, dishId: p.line.dishId, name: p.name }));
  const message = problems.length
    ? `${problems.map((p) => `${p.name} ${problemText(p)}`).join(". ")}. We took ${problems.length === 1 ? "it" : "them"} out of your cart. Please check your cart and place the order again.`
    : "A dish in your cart changed. Please check your cart and place the order again.";
  return { result: "unavailable", menu, removed, message };
}

export async function placeGuestOrder(token: string, body: unknown): Promise<PlaceResult> {
  const read = readOrderRequest(body);
  if (!read.ok) return { kind: "invalid", message: read.error };
  const { order } = read;

  let admin: Admin;
  let table: Table | null;
  try {
    admin = createAdminClient();
    table = await findTable(admin, token);
  } catch {
    return { kind: "unknown" };
  }
  if (!table) return { kind: "bad_qr" };

  try {
    // A retry of an order that already went through: answer with that
    // order, even if prices changed since. Never place it twice.
    const earlier = await admin
      .from("orders")
      .select("id, session_id, table_sessions!inner(table_id)")
      .eq("request_id", order.requestId)
      .maybeSingle();
    if (earlier.error) throw earlier.error;
    if (earlier.data) {
      const row = earlier.data as unknown as { id: string; session_id: string; table_sessions: { table_id: string } };
      if (row.table_sessions.table_id !== table.id) {
        return { kind: "invalid", message: "Your cart could not be read. Please try again." };
      }
      const status = await readStatus(admin, table, row.session_id);
      if (!status) return { kind: "unknown" };
      return { kind: "answer", answer: { result: "placed", orderId: row.id, status }, sessionId: row.session_id };
    }

    // Check the cart against today's menu before placing anything.
    const menu = await loadMenu(admin, table.restaurantId);
    const priced = priceCart(menu, order.lines);
    if (priced.problems.length) return { kind: "answer", answer: unavailableAnswer(menu, order.lines, null) };
    if (priced.totalPaise !== order.shownTotalPaise) {
      return {
        kind: "answer",
        answer: { result: "prices_changed", menu, message: "Some prices changed. Please check your cart and place the order again." },
      };
    }

    const placed = await admin.rpc("place_order", {
      p_qr: token,
      p_lines: toOrderLines(order.lines),
      p_note: order.note,
      p_request: order.requestId,
    });
    if (placed.error) {
      // P0001: place_order said no, with a message. Anything else with a
      // database code is a clear refusal too. No code: we never heard back.
      if (!placed.error.code) return { kind: "unknown" };
      const mapped = placeOrderError(placed.error.code === "P0001" ? placed.error.message : "");
      if (mapped.code === "unavailable" || mapped.code === "options") {
        const fresh = await loadMenu(admin, table.restaurantId);
        return { kind: "answer", answer: unavailableAnswer(fresh, order.lines, mapped.dishName) };
      }
      if (mapped.code === "bad_qr") return { kind: "bad_qr" };
      return {
        kind: "answer",
        answer: {
          result: "refused",
          code: mapped.code,
          message: mapped.message,
          tablePaid: mapped.code === "paid" ? true : undefined,
        },
      };
    }

    const result = placed.data as { order_id: string; session_id: string; code: string };
    // place_order answers a known request_id from ANY table. Only trust a
    // visit that belongs to this token's table before giving the cookie.
    const status = await readStatus(admin, table, result.session_id);
    if (!status) {
      log("placed order on another table", null);
      return { kind: "invalid", message: "Your cart could not be read. Please try again." };
    }
    return { kind: "answer", answer: { result: "placed", orderId: result.order_id, status }, sessionId: result.session_id };
  } catch (error) {
    log("place order", error as { code?: string });
    return { kind: "unknown" };
  }
}

export async function guestCall(
  token: string,
  sessionId: string | undefined,
  kind: "waiter" | "pay",
): Promise<{ ok: true; status: GuestStatus } | { ok: false; message: string; status?: GuestStatus | null } | { ok: false; badQr: true }> {
  try {
    const admin = createAdminClient();
    const table = await findTable(admin, token);
    if (!table) return { ok: false, badQr: true };
    const status = await readStatus(admin, table, sessionId);
    if (!status || status.visit !== "open") {
      return { ok: false, message: "Your visit has ended, so this request was not sent.", status };
    }
    if (kind === "pay" && status.orders.some((o) => o.status === "waiting")) {
      return { ok: false, message: "An order is still waiting for staff. You can pay after it is checked.", status };
    }
    const { error } = await admin.rpc("guest_request", { p_session: sessionId, p_kind: kind });
    if (error) {
      log("guest request", error);
      return { ok: false, message: "That did not reach our staff. Please try again, or wave to them.", status };
    }
    const fresh = await readStatus(admin, table, sessionId);
    return fresh ? { ok: true, status: fresh } : { ok: false, message: "Please refresh the page." };
  } catch {
    return { ok: false, message: "That did not reach our staff. Please check your internet and try again." };
  }
}

/** May the phone forget its visit? Only when the visit is over. */
export async function visitIsOver(token: string, sessionId: string | undefined): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const table = await findTable(admin, token);
    if (!table) return true;
    const status = await readStatus(admin, table, sessionId);
    return !status || status.visit === "cleared" || status.visit === "not_accepted";
  } catch {
    return false;
  }
}
