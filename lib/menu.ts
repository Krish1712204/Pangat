import "server-only";

import { randomUUID } from "node:crypto";

import type { StaffContext } from "@/lib/auth/session";
import type {
  DishFields,
  DishRow,
  DishStore,
  OptionKind,
  OptionRow,
  PhotoStep,
  StoreResult,
} from "@/lib/dish-save";
import { menuDbMessage } from "@/lib/menu-errors";
import type { MenuData, MenuDish } from "@/lib/menu-types";
import type { PhotoType } from "@/lib/photo-type";
import { createClient } from "@/lib/supabase/server";

// Everything here uses the signed-in person's own Supabase client, so the
// database security rules apply. The restaurant id always comes from their
// staff record (StaffContext), never from the browser, and every query
// filters on it as well.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const PHOTO_BUCKET = "menu-photos";

type ItemRow = {
  id: string;
  category_id: string;
  station_id: string;
  name: string;
  description: string;
  price_paise: number;
  is_veg: boolean;
  available: boolean;
  archived: boolean;
  photo_path: string | null;
  item_options: { id: string; kind: OptionKind; name: string; price_paise: number; sort: number }[] | null;
};

const ITEM_COLUMNS =
  "id, category_id, station_id, name, description, price_paise, is_veg, available, archived, photo_path, item_options(id, kind, name, price_paise, sort)";

const bySortThenName = <T extends { sort: number; name: string }>(a: T, b: T) =>
  a.sort - b.sort || a.name.localeCompare(b.name);

export function photoUrl(supabase: Supabase, path: string | null): string | null {
  if (!path) return null;
  return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function loadMenu(
  ctx: StaffContext,
): Promise<{ ok: true; data: MenuData } | { ok: false; error: string }> {
  const supabase = await createClient();
  const isOwner = ctx.role === "owner";

  let items = supabase.from("menu_items").select(ITEM_COLUMNS).eq("restaurant_id", ctx.restaurantId);
  if (!isOwner) items = items.eq("archived", false);

  const [sections, stations, dishes, restaurant, open] = await Promise.all([
    supabase.from("categories").select("id, name, sort").eq("restaurant_id", ctx.restaurantId),
    supabase.from("stations").select("id, name").eq("restaurant_id", ctx.restaurantId).order("name"),
    items.order("sort").order("name"),
    supabase.from("restaurants").select("gst_rate, gstin").eq("id", ctx.restaurantId).single(),
    isOwner
      ? supabase
          .from("table_sessions")
          .select("id", { count: "exact", head: true })
          .eq("restaurant_id", ctx.restaurantId)
          .eq("status", "open")
      : Promise.resolve(null),
  ]);

  const failed = [sections, stations, dishes, restaurant].find((r) => r.error);
  if (failed?.error) {
    menuDbMessage(failed.error, "load menu");
    return { ok: false, error: "Could not load the menu. Check your internet and try again." };
  }

  const data: MenuData = {
    sections: ((sections.data ?? []) as { id: string; name: string; sort: number }[]).sort(bySortThenName),
    stations: (stations.data ?? []) as { id: string; name: string }[],
    dishes: ((dishes.data ?? []) as unknown as ItemRow[]).map(
      (row): MenuDish => ({
        id: row.id,
        categoryId: row.category_id,
        stationId: row.station_id,
        name: row.name,
        description: row.description,
        pricePaise: row.price_paise,
        isVeg: row.is_veg,
        available: row.available,
        archived: row.archived,
        photoUrl: photoUrl(supabase, row.photo_path),
        options: (row.item_options ?? [])
          .map((o) => ({ id: o.id, kind: o.kind, name: o.name, pricePaise: o.price_paise, sort: o.sort }))
          .sort(bySortThenName),
      }),
    ),
    gstRate: Number((restaurant.data as { gst_rate: number | string }).gst_rate),
    gstin: (restaurant.data as { gstin: string }).gstin,
    // If counting fails, we just leave the warning out.
    openTables: open && !open.error ? (open.count ?? 0) : null,
  };
  return { ok: true, data };
}

function fail(error: { code?: unknown; message?: unknown } | null, where: string): { ok: false; error: string } {
  return { ok: false, error: menuDbMessage(error, where) };
}

const notFound = {
  ok: false as const,
  error: "This dish was not found. It may have been changed somewhere else. Please refresh the page.",
};

/** The database writes for saving a dish, for lib/dish-save.ts. */
export function createDishStore(supabase: Supabase, restaurantId: string): DishStore {
  const dishColumns = (fields: DishFields) => ({
    name: fields.name,
    description: fields.description,
    price_paise: fields.pricePaise,
    is_veg: fields.isVeg,
    category_id: fields.categoryId,
    station_id: fields.stationId,
  });

  return {
    async loadDish(id) {
      const { data, error } = await supabase
        .from("menu_items")
        .select(ITEM_COLUMNS)
        .eq("id", id)
        .eq("restaurant_id", restaurantId)
        .maybeSingle();
      if (error) return fail(error, "load dish");
      if (!data) return { ok: true, value: null };
      const row = data as unknown as ItemRow & { photo_path: string | null };
      const dish: DishRow = {
        id: row.id,
        name: row.name,
        description: row.description,
        pricePaise: row.price_paise,
        isVeg: row.is_veg,
        categoryId: row.category_id,
        stationId: row.station_id,
        available: row.available,
        photoPath: row.photo_path,
      };
      const options: OptionRow[] = (row.item_options ?? []).map((o) => ({
        id: o.id,
        kind: o.kind,
        name: o.name,
        pricePaise: o.price_paise,
        sort: o.sort,
      }));
      return { ok: true, value: { dish, options } };
    },

    async insertDishSoldOut(fields) {
      // New dishes go to the end of their section.
      const last = await supabase
        .from("menu_items")
        .select("sort")
        .eq("restaurant_id", restaurantId)
        .eq("category_id", fields.categoryId)
        .order("sort", { ascending: false })
        .limit(1);
      if (last.error) return fail(last.error, "find dish order");
      const sort = ((last.data?.[0] as { sort: number } | undefined)?.sort ?? -1) + 1;

      const { data, error } = await supabase
        .from("menu_items")
        .insert({ restaurant_id: restaurantId, ...dishColumns(fields), available: false, sort })
        .select("id")
        .single();
      if (error) return fail(error, "add dish");
      return { ok: true, value: (data as { id: string }).id };
    },

    async updateDish(id, fields) {
      const { data, error } = await supabase
        .from("menu_items")
        .update(dishColumns(fields))
        .eq("id", id)
        .eq("restaurant_id", restaurantId)
        .select("id");
      if (error) return fail(error, "update dish");
      return data?.length ? { ok: true, value: null } : notFound;
    },

    async setAvailable(id, available) {
      // Only through the database function (CLAUDE.md rule 4). Our callers
      // have already checked this dish belongs to this restaurant.
      const { error } = await supabase.rpc("set_available", { p_item: id, p_available: available });
      if (error) return fail(error, "set available");
      return { ok: true, value: null };
    },

    async insertOption(dishId, option) {
      const { data, error } = await supabase
        .from("item_options")
        .insert({
          restaurant_id: restaurantId,
          menu_item_id: dishId,
          kind: option.kind,
          name: option.name,
          price_paise: option.pricePaise,
          sort: option.sort,
        })
        .select("id")
        .single();
      if (error) return fail(error, "add option");
      return { ok: true, value: (data as { id: string }).id };
    },

    async updateOption(dishId, optionId, option) {
      const { data, error } = await supabase
        .from("item_options")
        .update({ kind: option.kind, name: option.name, price_paise: option.pricePaise, sort: option.sort })
        .eq("id", optionId)
        .eq("menu_item_id", dishId)
        .eq("restaurant_id", restaurantId)
        .select("id");
      if (error) return fail(error, "update option");
      return data?.length
        ? { ok: true, value: null }
        : { ok: false, error: "This option was removed somewhere else. Close the dish and open it again." };
    },

    async deleteOption(dishId, optionId): Promise<StoreResult> {
      const { error } = await supabase
        .from("item_options")
        .delete()
        .eq("id", optionId)
        .eq("menu_item_id", dishId)
        .eq("restaurant_id", restaurantId);
      // Already gone is fine: that is what we wanted.
      if (error) return fail(error, "remove option");
      return { ok: true, value: null };
    },
  };
}

/**
 * Saves a new photo for a dish: upload under a new random name, point the
 * dish at it, and only then delete the old file. The bytes were already
 * checked to be a real WebP or JPEG.
 */
export function createPhotoStep(
  supabase: Supabase,
  restaurantId: string,
  bytes: Uint8Array,
  type: PhotoType,
): PhotoStep {
  return async (dishId, oldPath) => {
    const path = `${restaurantId}/${randomUUID()}.${type.ext}`;
    const storage = supabase.storage.from(PHOTO_BUCKET);

    const uploaded = await storage.upload(path, bytes, {
      contentType: type.contentType,
      upsert: false,
      cacheControl: "31536000",
    });
    if (uploaded.error) {
      console.error("[menu] photo upload failed:", uploaded.error.name);
      return { ok: false, error: "The photo could not be uploaded. Check your internet and try again." };
    }

    const { data, error } = await supabase
      .from("menu_items")
      .update({ photo_path: path })
      .eq("id", dishId)
      .eq("restaurant_id", restaurantId)
      .select("id");
    if (error || !data?.length) {
      // The dish still shows its old photo. Remove the file nobody uses.
      await storage.remove([path]);
      return {
        ok: false,
        error: error ? menuDbMessage(error, "set photo") : "This dish was not found. Please refresh the page.",
      };
    }

    if (oldPath && oldPath !== path && oldPath.startsWith(`${restaurantId}/`)) {
      const removed = await storage.remove([oldPath]);
      if (removed.error) {
        console.error("[menu] old photo delete failed:", removed.error.name);
        return { ok: true, note: "The old photo file could not be deleted. Guests will not see it." };
      }
    }
    return { ok: true };
  };
}
