// Menu data as the menu screen sees it. Money is whole paise.
import type { OptionKind } from "@/lib/dish-save";

export type MenuSection = { id: string; name: string; sort: number };

export type MenuStation = { id: string; name: string };

export type MenuOption = {
  id: string;
  kind: OptionKind;
  name: string;
  pricePaise: number;
  sort: number;
};

export type MenuDish = {
  id: string;
  categoryId: string;
  stationId: string;
  name: string;
  description: string;
  pricePaise: number;
  isVeg: boolean;
  available: boolean;
  archived: boolean;
  photoUrl: string | null;
  options: MenuOption[];
};

export type MenuData = {
  sections: MenuSection[];
  stations: MenuStation[];
  /** For counter and kitchen staff: archived dishes are left out. */
  dishes: MenuDish[];
  gstRate: number;
  /** Empty when the owner has not added one. */
  gstin: string;
  /** Tables eating now. Only loaded for the owner. */
  openTables: number | null;
};

export type ActionResult = { ok: true; notice?: string } | { ok: false; error: string };

export type DishSaveResult =
  | { status: "invalid"; errors: Record<string, string> }
  | { status: "saved"; dishId: string; message: string }
  | {
      status: "partial";
      dishId: string | null;
      message: string;
      dataSaved: boolean;
      leftSoldOut: boolean;
      /** Send back on Try again, see SaveOutcome.availableAfter. */
      availableAfter: boolean | null;
      /** The photo was saved, so Try again must not send it again. */
      photoSaved: boolean;
    };

/** 0% for restaurants that cannot charge GST. */
export const GST_RATES = [0, 5, 18] as const;

/** Name limits. Dish names match the database check (1 to 60). */
export const LIMITS = {
  dishName: 60,
  description: 140,
  sectionName: 40,
  stationName: 40,
  optionName: 40,
  options: 30,
} as const;
