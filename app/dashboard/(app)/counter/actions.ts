"use server";

import { getStaffContext, type StaffContext } from "@/lib/auth/session";
import { DISCOUNTS, METHODS, METHOD_LABEL, checkBeforePayment, counterError } from "@/lib/counter-logic";
import type { ActionResult, PaymentResult } from "@/lib/counter-types";
import { isUuid } from "@/lib/guest-cart";
import { formatRupees } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

// Owner and counter staff. Every action checks the role on the server, takes
// the restaurant from the staff record, checks the order or visit belongs to
// it, then changes things only through the database functions.

const OUT_OF_DATE = "This screen is out of date. It will refresh now.";

async function counterStaff(): Promise<{ ctx: StaffContext } | { error: string }> {
  const ctx = await getStaffContext();
  if (!ctx) return { error: "You were signed out. Please sign in again." };
  if (ctx.role !== "owner" && ctx.role !== "counter") return { error: "Only the owner and counter staff can do this." };
  return { ctx };
}

function fail(error: { message?: string; code?: string } | null): { ok: false; error: string } {
  if (error && !error.code) return { ok: false, error: "Could not reach the database. Check your internet and try again." };
  return { ok: false, error: counterError(error?.message).message };
}

async function ourOrder(ctx: StaffContext, id: unknown) {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("orders").select("order_no").eq("id", id).eq("restaurant_id", ctx.restaurantId).maybeSingle();
  return data ? { supabase, no: (data as { order_no: number }).order_no } : null;
}

async function ourSession(ctx: StaffContext, id: unknown) {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("table_sessions")
    .select("id, status, dining_tables(label)")
    .eq("id", id)
    .eq("restaurant_id", ctx.restaurantId)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as { status: string; dining_tables: { label: string } | null };
  return { supabase, status: row.status, label: row.dining_tables?.label ?? "This table" };
}

export async function approveOrder(orderId: unknown): Promise<ActionResult> {
  const auth = await counterStaff();
  if ("error" in auth) return { ok: false, error: auth.error };
  const order = await ourOrder(auth.ctx, orderId);
  if (!order) return { ok: false, error: OUT_OF_DATE };
  const { error } = await order.supabase.rpc("approve_order", { p_order: orderId });
  if (error) return fail(error);
  return { ok: true, notice: `Order ${order.no} approved. The kitchen has it now.` };
}

export async function rejectOrder(orderId: unknown): Promise<ActionResult> {
  const auth = await counterStaff();
  if ("error" in auth) return { ok: false, error: auth.error };
  const order = await ourOrder(auth.ctx, orderId);
  if (!order) return { ok: false, error: OUT_OF_DATE };
  const { error } = await order.supabase.rpc("reject_order", { p_order: orderId });
  if (error) return fail(error);
  return { ok: true, notice: `Order ${order.no} rejected. The guest can send it again.` };
}

export async function waiterSent(sessionId: unknown): Promise<ActionResult> {
  const auth = await counterStaff();
  if ("error" in auth) return { ok: false, error: auth.error };
  const session = await ourSession(auth.ctx, sessionId);
  if (!session) return { ok: false, error: OUT_OF_DATE };
  const { error } = await session.supabase.rpc("waiter_sent", { p_session: sessionId });
  if (error) return fail(error);
  return { ok: true };
}

export async function setDiscount(sessionId: unknown, percent: unknown): Promise<ActionResult> {
  const auth = await counterStaff();
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!DISCOUNTS.includes(percent as (typeof DISCOUNTS)[number])) return { ok: false, error: "Choose a discount from the list." };
  const session = await ourSession(auth.ctx, sessionId);
  if (!session) return { ok: false, error: OUT_OF_DATE };
  const { error } = await session.supabase.rpc("set_discount", { p_session: sessionId, p_percent: percent });
  if (error) return fail(error);
  return { ok: true, notice: percent ? `${percent}% discount for ${session.label}.` : `No discount for ${session.label}.` };
}

/**
 * shownTotal: what staff confirmed. staff_bill is read again first; if the
 * total changed, nothing is taken. After take_payment, the saved bill is read,
 * so staff see any difference to collect or return.
 */
export async function takePayment(sessionId: unknown, method: unknown, shownTotal: unknown): Promise<PaymentResult> {
  const auth = await counterStaff();
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!METHODS.includes(method as (typeof METHODS)[number])) return { ok: false, error: "Choose Cash, UPI or Card." };
  if (typeof shownTotal !== "number" || !Number.isSafeInteger(shownTotal)) return { ok: false, error: OUT_OF_DATE };
  const session = await ourSession(auth.ctx, sessionId);
  if (!session) return { ok: false, error: OUT_OF_DATE };
  const { supabase } = session;

  const [fresh, waiting, bill] = await Promise.all([
    supabase.rpc("staff_bill", { p_session: sessionId }).single(),
    supabase.from("orders").select("id").eq("session_id", sessionId).eq("status", "waiting").limit(1),
    supabase.from("bills").select("id").eq("session_id", sessionId).maybeSingle(),
  ]);
  if (fresh.error) return fail(fresh.error);
  if (waiting.error || bill.error) return fail(waiting.error ?? bill.error);

  const check = checkBeforePayment({
    shownTotal,
    freshTotal: (fresh.data as { total: number }).total,
    hasWaiting: (waiting.data ?? []).length > 0,
    alreadyPaid: !!bill.data,
    formatRupees,
  });
  if (!check.ok) {
    return check.reason === "changed" ? { ok: false, changedTotal: check.newTotal, error: check.message } : { ok: false, error: check.message };
  }

  const paid = await supabase.rpc("take_payment", { p_session: sessionId, p_method: method });
  if (paid.error) return fail(paid.error);

  const saved = await supabase
    .from("bills")
    .select("id, invoice_no, total_paise")
    .eq("id", paid.data as string)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .single();
  if (saved.error) {
    return { ok: false, error: `Payment by ${METHOD_LABEL[method as string]} was saved, but we could not read the bill. Refresh to see the invoice.` };
  }
  const row = saved.data as { id: string; invoice_no: string; total_paise: number };
  return { ok: true, billId: row.id, invoiceNo: row.invoice_no, confirmedPaise: shownTotal, savedPaise: row.total_paise };
}

export async function clearTable(sessionId: unknown): Promise<ActionResult> {
  const auth = await counterStaff();
  if ("error" in auth) return { ok: false, error: auth.error };
  const session = await ourSession(auth.ctx, sessionId);
  if (!session) return { ok: false, error: OUT_OF_DATE };
  const { error } = await session.supabase.rpc("clear_table", { p_session: sessionId });
  if (error) return fail(error);
  return { ok: true, notice: `${session.label} is free for the next guests.` };
}
