"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { getStaffContext, type StaffContext } from "@/lib/auth/session";
import { isUuid } from "@/lib/dish-input";
import { menuDbMessage } from "@/lib/menu-errors";
import type { ActionResult } from "@/lib/menu-types";
import { cleanLabel, labelKey, labelProblem, listNames, parseTableNames } from "@/lib/table-names";
import { createClient } from "@/lib/supabase/server";

// Owner only. Every action checks the role on the server, takes the
// restaurant id from the owner's staff record (never from the browser),
// and uses their own Supabase client so the security rules apply too.

const PATH = "/dashboard/tables";
const OUT_OF_DATE = "This screen is out of date. Please refresh the page.";

async function owner(): Promise<{ ctx: StaffContext } | { error: string }> {
  const ctx = await getStaffContext();
  if (!ctx) return { error: "You were signed out. Please sign in again." };
  if (ctx.role !== "owner") return { error: "Only the owner can change tables." };
  return { ctx };
}

async function findTable(ctx: StaffContext, id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("dining_tables")
    .select("id, label")
    .eq("id", id)
    .eq("restaurant_id", ctx.restaurantId)
    .maybeSingle();
  return { supabase, table: data as { id: string; label: string } | null, error };
}

export async function addTables(input: unknown): Promise<ActionResult> {
  const auth = await owner();
  if ("error" in auth) return { ok: false, error: auth.error };
  const parsed = parseTableNames(input);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("dining_tables")
    .select("label")
    .eq("restaurant_id", auth.ctx.restaurantId);
  if (error) return { ok: false, error: menuDbMessage(error, "load tables") };

  const existing = new Set(((rows ?? []) as { label: string }[]).map((r) => labelKey(r.label)));
  const toAdd = parsed.names.filter((name) => !existing.has(labelKey(name)));
  const skipped = parsed.names.filter((name) => existing.has(labelKey(name)));

  let added: string[] = [];
  if (toAdd.length) {
    // One statement: all or nothing. A name someone added a moment ago
    // is skipped by the database instead of failing the whole list.
    const { data, error: insertError } = await supabase
      .from("dining_tables")
      .upsert(
        toAdd.map((label) => ({ restaurant_id: auth.ctx.restaurantId, label })),
        { onConflict: "restaurant_id,label", ignoreDuplicates: true },
      )
      .select("label");
    if (insertError) return { ok: false, error: menuDbMessage(insertError, "add tables") };
    added = ((data ?? []) as { label: string }[]).map((r) => r.label);
    const addedKeys = new Set(added.map(labelKey));
    skipped.push(...toAdd.filter((name) => !addedKeys.has(labelKey(name))));
  }
  if (added.length) revalidatePath(PATH);

  const parts: string[] = [];
  if (added.length) parts.push(`Added ${added.length === 1 ? added[0] : `${added.length} tables`}.`);
  if (skipped.length) {
    parts.push(
      `Skipped ${listNames(skipped)}: ${skipped.length === 1 ? "it already exists" : "they already exist"}.`,
    );
  }
  if (parsed.repeated.length) {
    parts.push(`${listNames(parsed.repeated)} ${parsed.repeated.length === 1 ? "was" : "were"} typed twice, so added once.`);
  }
  if (!added.length) return { ok: false, error: parts.join(" ") || "No tables were added." };
  return { ok: true, notice: parts.join(" ") };
}

export async function renameTable(id: unknown, rawName: unknown): Promise<ActionResult> {
  const auth = await owner();
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id)) return { ok: false, error: OUT_OF_DATE };
  const label = cleanLabel(typeof rawName === "string" ? rawName : "");
  const problem = labelProblem(label);
  if (problem) return { ok: false, error: problem };

  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("dining_tables")
    .select("id, label")
    .eq("restaurant_id", auth.ctx.restaurantId);
  if (error) return { ok: false, error: menuDbMessage(error, "load tables") };
  const list = (rows ?? []) as { id: string; label: string }[];
  const current = list.find((r) => r.id === id);
  if (!current) return { ok: false, error: OUT_OF_DATE };
  if (current.label === label) return { ok: true };
  if (list.some((r) => r.id !== id && labelKey(r.label) === labelKey(label))) {
    return { ok: false, error: `You already have a table called "${label}".` };
  }

  const { data, error: updateError } = await supabase
    .from("dining_tables")
    .update({ label })
    .eq("id", id)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .select("id");
  if (updateError) {
    return { ok: false, error: menuDbMessage(updateError, "rename table", `You already have a table called "${label}".`) };
  }
  if (!data?.length) return { ok: false, error: OUT_OF_DATE };
  revalidatePath(PATH);
  return { ok: true, notice: "The QR still works, but the printed card shows the old name. Print a new card." };
}

export async function makeNewQr(id: unknown): Promise<ActionResult> {
  const auth = await owner();
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id)) return { ok: false, error: OUT_OF_DATE };

  const { supabase, table, error } = await findTable(auth.ctx, id);
  if (error) return { ok: false, error: menuDbMessage(error, "find table") };
  if (!table) return { ok: false, error: OUT_OF_DATE };

  // Accepted small risk: a guest could open a session between this check
  // and the update below. See the step 5 plan.
  const open = await supabase
    .from("table_sessions")
    .select("id")
    .eq("restaurant_id", auth.ctx.restaurantId)
    .eq("table_id", id)
    .eq("status", "open")
    .limit(1);
  if (open.error) return { ok: false, error: menuDbMessage(open.error, "check open session") };
  if (open.data?.length) {
    return {
      ok: false,
      error: `${table.label} has guests right now. Make a new QR after the bill is paid and the table is cleared.`,
    };
  }

  const { data, error: updateError } = await supabase
    .from("dining_tables")
    .update({ qr_token: randomUUID() })
    .eq("id", id)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .select("id");
  if (updateError) return { ok: false, error: menuDbMessage(updateError, "new qr") };
  if (!data?.length) return { ok: false, error: OUT_OF_DATE };
  revalidatePath(PATH);
  return { ok: true, notice: `${table.label} has a new QR. The old printed card no longer works. Print the new card.` };
}

export async function deleteTable(id: unknown): Promise<ActionResult> {
  const auth = await owner();
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id)) return { ok: false, error: OUT_OF_DATE };

  const { supabase, table, error } = await findTable(auth.ctx, id);
  if (error) return { ok: false, error: menuDbMessage(error, "find table") };
  if (!table) return { ok: false, error: OUT_OF_DATE };

  const used = `${table.label} cannot be deleted because guests have ordered there before, and old orders and bills need it. You can rename it instead.`;
  const sessions = await supabase
    .from("table_sessions")
    .select("id")
    .eq("restaurant_id", auth.ctx.restaurantId)
    .eq("table_id", id)
    .limit(1);
  if (sessions.error) return { ok: false, error: menuDbMessage(sessions.error, "check table use") };
  if (sessions.data?.length) return { ok: false, error: used };

  const { data, error: deleteError } = await supabase
    .from("dining_tables")
    .delete()
    .eq("id", id)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .select("id");
  if (deleteError) {
    // The database refuses to delete a table with old visits.
    if (deleteError.code === "23503") return { ok: false, error: used };
    return { ok: false, error: menuDbMessage(deleteError, "delete table") };
  }
  if (!data?.length) return { ok: false, error: OUT_OF_DATE };
  revalidatePath(PATH);
  return { ok: true, notice: `${table.label} deleted.` };
}
