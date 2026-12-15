import "server-only";

import {
  KIND_LABEL,
  cleanName,
  normalizeName,
  type DishFields,
  type OptionInput,
  type OptionKind,
} from "@/lib/dish-save";
import { text } from "@/lib/form-state";
import { LIMITS } from "@/lib/menu-types";
import { parseRupees } from "@/lib/money";
import { MAX_PHOTO_BYTES, sniffPhotoType, type PhotoType } from "@/lib/photo-type";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export type DishForm = {
  dishId: string | null;
  fields: DishFields;
  options: OptionInput[];
  availableAfter: boolean | undefined;
  photo: { bytes: Uint8Array; type: PhotoType } | null;
};

const KINDS: OptionKind[] = ["size", "choice", "extra"];

/**
 * Reads and checks the whole dish form before anything is written.
 * Errors are keyed by field name, or "opt:<key>" for one option row.
 * Prices arrive as the text the owner typed, never as paise.
 */
export async function readDishForm(
  formData: FormData,
): Promise<{ ok: true; form: DishForm } | { ok: false; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};

  const dishIdText = text(formData, "dishId");
  const dishId = dishIdText === "" ? null : dishIdText;
  if (dishId !== null && !isUuid(dishId)) errors.form = "This dish is out of date. Please refresh the page.";

  const name = cleanName(text(formData, "name"));
  if (!name) errors.name = "Type the dish name.";
  else if (name.length > LIMITS.dishName) errors.name = `Keep the name under ${LIMITS.dishName} letters.`;

  const description = cleanName(text(formData, "description"));
  if (description.length > LIMITS.description) {
    errors.description = `Keep the description under ${LIMITS.description} letters.`;
  }

  const price = parseRupees(text(formData, "price"));
  if (!price.ok) errors.price = price.error;

  const veg = text(formData, "type");
  if (veg !== "veg" && veg !== "nonveg") errors.type = "Choose Veg or Non-veg.";

  const categoryId = text(formData, "categoryId");
  if (!isUuid(categoryId)) errors.categoryId = "Choose a section.";
  const stationId = text(formData, "stationId");
  if (!isUuid(stationId)) errors.stationId = "Choose a kitchen station.";

  const availableText = text(formData, "availableAfter");
  const availableAfter = availableText === "true" ? true : availableText === "false" ? false : undefined;

  // Options come as JSON: [{ key, id, kind, name, price }].
  const options: OptionInput[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text(formData, "options") || "[]");
  } catch {
    raw = null;
  }
  if (!Array.isArray(raw)) {
    errors.form = "The options could not be read. Please refresh the page.";
  } else if (raw.length > LIMITS.options) {
    errors.form = `A dish can have at most ${LIMITS.options} options.`;
  } else {
    const seen = new Set<string>();
    raw.forEach((item: unknown, index) => {
      const row = (item ?? {}) as Record<string, unknown>;
      const key = typeof row.key === "string" && row.key.length <= 40 ? row.key : `row${index}`;
      const field = `opt:${key}`;
      const kind = row.kind as OptionKind;
      if (!KINDS.includes(kind)) {
        errors.form = "The options could not be read. Please refresh the page.";
        return;
      }
      const id = row.id === null || row.id === undefined ? null : row.id;
      if (id !== null && !isUuid(id)) {
        errors.form = "The options could not be read. Please refresh the page.";
        return;
      }

      const label = KIND_LABEL[kind].one;
      const optionName = cleanName(typeof row.name === "string" ? row.name : "");
      if (!optionName) {
        errors[field] = `Type a name for this ${label}, or remove it.`;
        return;
      }
      if (optionName.length > LIMITS.optionName) {
        errors[field] = `Keep the name under ${LIMITS.optionName} letters.`;
        return;
      }
      const dupKey = `${kind}:${normalizeName(optionName)}`;
      if (seen.has(dupKey)) {
        errors[field] = `You already have a ${label} called "${optionName}". Give each a different name.`;
        return;
      }
      seen.add(dupKey);

      let pricePaise = 0;
      if (kind !== "choice") {
        const parsed = parseRupees(row.price, { allowZero: kind === "extra" });
        if (!parsed.ok) {
          errors[field] =
            kind === "extra" && parsed.error === "Type a price."
              ? "Type a price, or 0 if it is free."
              : parsed.error.replace("The price", `A ${label}'s price`);
          return;
        }
        pricePaise = parsed.paise;
      }
      options.push({ id, kind, name: optionName, pricePaise, sort: index });
    });
  }

  // The photo, if a new one was chosen. The browser already shrank it.
  let photo: DishForm["photo"] = null;
  const file = formData.get("photo");
  if (file instanceof Blob && file.size > 0) {
    if (file.size > MAX_PHOTO_BYTES) {
      errors.photo = "This photo is still too big after shrinking. Try another photo.";
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = sniffPhotoType(bytes);
      if (!type) errors.photo = "This photo must be a JPG or WebP. Choose the photo again.";
      else photo = { bytes, type };
    }
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    form: {
      dishId,
      fields: {
        name,
        description,
        pricePaise: price.ok ? price.paise : 0,
        isVeg: veg === "veg",
        categoryId,
        stationId,
      },
      options,
      availableAfter,
      photo,
    },
  };
}
