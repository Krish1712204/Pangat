"use server";

import { revalidatePath } from "next/cache";

import { getStaffContext, type StaffContext } from "@/lib/auth/session";
import { cleanName, normalizeName, saveDish } from "@/lib/dish-save";
import { isUuid, readDishForm } from "@/lib/dish-input";
import { createDishStore, createPhotoStep } from "@/lib/menu";
import { menuDbMessage } from "@/lib/menu-errors";
import { GST_RATES, LIMITS, type ActionResult, type DishSaveResult } from "@/lib/menu-types";
import type { Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

// Every action here:
// 1. checks on the server who is signed in and their role,
// 2. takes the restaurant id from their staff record, never from the browser,
// 3. uses their own Supabase client, so the database security rules apply too.

const PATH = "/dashboard/menu";
const OUT_OF_DATE = "This screen is out of date. Please refresh the page.";

async function signedIn(roles: readonly Role[]): Promise<{ ctx: StaffContext } | { error: string }> {
  const ctx = await getStaffContext();
  if (!ctx) return { error: "You were signed out. Please sign in again." };
  if (!roles.includes(ctx.role)) {
    return { error: roles.length === 1 ? "Only the owner can change the menu." : "You are not allowed to do this." };
  }
  return { ctx };
}

const OWNER = ["owner"] as const;
const ANY_STAFF = ["owner", "counter", "kitchen"] as const;

function nameProblem(name: string, max: number, what: string): string | null {
  if (!name) return `Type a name for the ${what}.`;
  if (name.length > max) return `Keep the name under ${max} letters.`;
  return null;
}

// ---- Sections ---------------------------------------------------------------

type NamedRow = { id: string; name: string; sort: number };

async function loadSections(ctx: StaffContext) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, sort")
    .eq("restaurant_id", ctx.restaurantId);
  const rows = ((data ?? []) as NamedRow[]).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  return { supabase, rows, error };
}

export async function addSection(rawName: unknown): Promise<ActionResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { ok: false, error: auth.error };
  const name = cleanName(typeof rawName === "string" ? rawName : "");
  const problem = nameProblem(name, LIMITS.sectionName, "section");
  if (problem) return { ok: false, error: problem };

  const { supabase, rows, error } = await loadSections(auth.ctx);
  if (error) return { ok: false, error: menuDbMessage(error, "load sections") };
  if (rows.some((r) => normalizeName(r.name) === normalizeName(name))) {
    return { ok: false, error: `You already have a section called "${name}".` };
  }

  const sort = rows.reduce((max, r) => Math.max(max, r.sort), -1) + 1;
  const { error: insertError } = await supabase
    .from("categories")
    .insert({ restaurant_id: auth.ctx.restaurantId, name, sort });
  if (insertError) {
    return { ok: false, error: menuDbMessage(insertError, "add section", `You already have a section called "${name}".`) };
  }
  revalidatePath(PATH);
  return { ok: true, notice: `Section "${name}" added.` };
}

export async function renameSection(id: unknown, rawName: unknown): Promise<ActionResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id)) return { ok: false, error: OUT_OF_DATE };
  const name = cleanName(typeof rawName === "string" ? rawName : "");
  const problem = nameProblem(name, LIMITS.sectionName, "section");
  if (problem) return { ok: false, error: problem };

  const { supabase, rows, error } = await loadSections(auth.ctx);
  if (error) return { ok: false, error: menuDbMessage(error, "load sections") };
  if (rows.some((r) => r.id !== id && normalizeName(r.name) === normalizeName(name))) {
    return { ok: false, error: `You already have a section called "${name}".` };
  }

  const { data, error: updateError } = await supabase
    .from("categories")
    .update({ name })
    .eq("id", id)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .select("id");
  if (updateError) {
    return { ok: false, error: menuDbMessage(updateError, "rename section", `You already have a section called "${name}".`) };
  }
  if (!data?.length) return { ok: false, error: OUT_OF_DATE };
  revalidatePath(PATH);
  return { ok: true, notice: "Section renamed." };
}

export async function moveSection(id: unknown, direction: unknown): Promise<ActionResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id) || (direction !== "up" && direction !== "down")) return { ok: false, error: OUT_OF_DATE };

  const { supabase, rows, error } = await loadSections(auth.ctx);
  if (error) return { ok: false, error: menuDbMessage(error, "load sections") };
  const from = rows.findIndex((r) => r.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from < 0) return { ok: false, error: OUT_OF_DATE };
  if (to < 0 || to >= rows.length) return { ok: true };

  const order = [...rows];
  [order[from], order[to]] = [order[to], order[from]];

  // Number them 0, 1, 2... and write only the ones that changed.
  const changes = order.map((row, sort) => ({ row, sort })).filter(({ row, sort }) => row.sort !== sort);
  const results = await Promise.all(
    changes.map(({ row, sort }) =>
      supabase
        .from("categories")
        .update({ sort })
        .eq("id", row.id)
        .eq("restaurant_id", auth.ctx.restaurantId)
        .select("id"),
    ),
  );
  revalidatePath(PATH);
  const failed = results.filter((r) => r.error || !r.data?.length);
  if (failed.length) {
    if (failed[0].error) menuDbMessage(failed[0].error, "move section");
    return {
      ok: false,
      error:
        failed.length === results.length
          ? "The new order was not saved. Please try again."
          : "The new order was only partly saved, so some sections may be in a different place. Please check the order and move them again.",
    };
  }
  return { ok: true };
}

export async function deleteSection(id: unknown): Promise<ActionResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id)) return { ok: false, error: OUT_OF_DATE };

  const supabase = await createClient();
  const [section, dishes] = await Promise.all([
    supabase.from("categories").select("name").eq("id", id).eq("restaurant_id", auth.ctx.restaurantId).maybeSingle(),
    supabase.from("menu_items").select("archived").eq("category_id", id).eq("restaurant_id", auth.ctx.restaurantId),
  ]);
  if (section.error || dishes.error) {
    return { ok: false, error: menuDbMessage(section.error ?? dishes.error, "check section") };
  }
  if (!section.data) return { ok: false, error: OUT_OF_DATE };
  const name = (section.data as { name: string }).name;

  const rows = (dishes.data ?? []) as { archived: boolean }[];
  const stillHas = (total: number, archived: number) =>
    `"${name}" still has ${total === 1 ? "1 dish" : `${total} dishes`}` +
    (archived ? ` (${archived} archived)` : "") +
    ". Move them to another section first: open each dish and change its Section." +
    (archived ? " Archived dishes are under Archived dishes at the bottom." : "");
  if (rows.length) {
    return { ok: false, error: stillHas(rows.length, rows.filter((r) => r.archived).length) };
  }

  const { data, error } = await supabase
    .from("categories")
    .delete()
    .eq("id", id)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .select("id");
  if (error) {
    // A dish was added to it a moment ago: the database refused.
    if (error.code === "23503") return { ok: false, error: `"${name}" still has dishes. Move them to another section first.` };
    return { ok: false, error: menuDbMessage(error, "delete section") };
  }
  if (!data?.length) return { ok: false, error: OUT_OF_DATE };
  revalidatePath(PATH);
  return { ok: true, notice: `Section "${name}" deleted.` };
}

// ---- Kitchen stations -------------------------------------------------------

export async function addStation(rawName: unknown): Promise<ActionResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { ok: false, error: auth.error };
  const name = cleanName(typeof rawName === "string" ? rawName : "");
  const problem = nameProblem(name, LIMITS.stationName, "station");
  if (problem) return { ok: false, error: problem };

  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("stations").select("name").eq("restaurant_id", auth.ctx.restaurantId);
  if (error) return { ok: false, error: menuDbMessage(error, "load stations") };
  if (((rows ?? []) as { name: string }[]).some((r) => normalizeName(r.name) === normalizeName(name))) {
    return { ok: false, error: `You already have a station called "${name}".` };
  }

  const { error: insertError } = await supabase.from("stations").insert({ restaurant_id: auth.ctx.restaurantId, name });
  if (insertError) {
    return { ok: false, error: menuDbMessage(insertError, "add station", `You already have a station called "${name}".`) };
  }
  revalidatePath(PATH);
  return { ok: true, notice: `Station "${name}" added.` };
}

export async function renameStation(id: unknown, rawName: unknown): Promise<ActionResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id)) return { ok: false, error: OUT_OF_DATE };
  const name = cleanName(typeof rawName === "string" ? rawName : "");
  const problem = nameProblem(name, LIMITS.stationName, "station");
  if (problem) return { ok: false, error: problem };

  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("stations")
    .select("id, name")
    .eq("restaurant_id", auth.ctx.restaurantId);
  if (error) return { ok: false, error: menuDbMessage(error, "load stations") };
  if (((rows ?? []) as { id: string; name: string }[]).some((r) => r.id !== id && normalizeName(r.name) === normalizeName(name))) {
    return { ok: false, error: `You already have a station called "${name}".` };
  }

  const { data, error: updateError } = await supabase
    .from("stations")
    .update({ name })
    .eq("id", id)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .select("id");
  if (updateError) {
    return { ok: false, error: menuDbMessage(updateError, "rename station", `You already have a station called "${name}".`) };
  }
  if (!data?.length) return { ok: false, error: OUT_OF_DATE };
  revalidatePath(PATH);
  return { ok: true, notice: "Station renamed." };
}

// ---- GST rate ---------------------------------------------------------------

export async function setGstRate(rate: unknown): Promise<ActionResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!GST_RATES.includes(rate as (typeof GST_RATES)[number])) {
    return { ok: false, error: "Choose 0%, 5% or 18%." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("restaurants")
    .update({ gst_rate: rate })
    .eq("id", auth.ctx.restaurantId)
    .select("id");
  if (error) return { ok: false, error: menuDbMessage(error, "set gst") };
  if (!data?.length) return { ok: false, error: OUT_OF_DATE };
  revalidatePath(PATH);
  return { ok: true, notice: `GST is now ${rate}%.` };
}

// ---- Dishes -----------------------------------------------------------------

/** Owner, counter and kitchen staff. Only through set_available. */
export async function setDishAvailable(id: unknown, available: unknown): Promise<ActionResult> {
  const auth = await signedIn(ANY_STAFF);
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id) || typeof available !== "boolean") return { ok: false, error: OUT_OF_DATE };

  const supabase = await createClient();
  // The database function checks the role; this checks it is OUR restaurant's
  // dish, for people who work at more than one restaurant.
  const { data: dish, error } = await supabase
    .from("menu_items")
    .select("name")
    .eq("id", id)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .eq("archived", false)
    .maybeSingle();
  if (error) return { ok: false, error: menuDbMessage(error, "find dish") };
  if (!dish) return { ok: false, error: OUT_OF_DATE };

  const { error: rpcError } = await supabase.rpc("set_available", { p_item: id, p_available: available });
  if (rpcError) return { ok: false, error: menuDbMessage(rpcError, "set available") };
  revalidatePath(PATH);
  const name = (dish as { name: string }).name;
  return { ok: true, notice: available ? `${name} is available again.` : `${name} is now Sold out.` };
}

async function setArchived(id: unknown, archived: boolean): Promise<ActionResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isUuid(id)) return { ok: false, error: OUT_OF_DATE };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("menu_items")
    .update({ archived })
    .eq("id", id)
    .eq("restaurant_id", auth.ctx.restaurantId)
    .select("name");
  if (error) return { ok: false, error: menuDbMessage(error, archived ? "archive dish" : "restore dish") };
  if (!data?.length) return { ok: false, error: OUT_OF_DATE };
  revalidatePath(PATH);
  const name = (data[0] as { name: string }).name;
  return { ok: true, notice: archived ? `${name} archived. Guests no longer see it.` : `${name} is back on the menu.` };
}

export async function archiveDish(id: unknown) {
  return setArchived(id, true);
}

export async function restoreDish(id: unknown) {
  return setArchived(id, false);
}

/** Add or edit a dish with its options and photo. See lib/dish-save.ts for the order. */
export async function saveDishAction(formData: FormData): Promise<DishSaveResult> {
  const auth = await signedIn(OWNER);
  if ("error" in auth) return { status: "invalid", errors: { form: auth.error } };

  const read = await readDishForm(formData);
  if (!read.ok) return { status: "invalid", errors: read.errors };
  const { form } = read;

  const supabase = await createClient();
  const store = createDishStore(supabase, auth.ctx.restaurantId);
  const photo = form.photo
    ? createPhotoStep(supabase, auth.ctx.restaurantId, form.photo.bytes, form.photo.type)
    : null;

  const outcome = await saveDish(store, {
    dishId: form.dishId,
    fields: form.fields,
    options: form.options,
    // A new dish is always created Sold out, then switched to this.
    availableAfter: form.dishId === null ? (form.availableAfter ?? true) : form.availableAfter,
    photo,
  });

  if (outcome.dishId || outcome.saved.length) revalidatePath(PATH);
  if (outcome.allSaved && outcome.dishId) {
    return { status: "saved", dishId: outcome.dishId, message: outcome.message };
  }
  return {
    status: "partial",
    dishId: outcome.dishId,
    message: outcome.message,
    dataSaved: outcome.dataSaved,
    leftSoldOut: outcome.leftSoldOut,
    availableAfter: outcome.availableAfter,
    photoSaved: outcome.saved.includes("the photo"),
  };
}
