"use server";

import { revalidatePath } from "next/cache";

import { getStaffContext } from "@/lib/auth/session";
import { text, type FormState } from "@/lib/form-state";
import { checkGstin } from "@/lib/gstin";
import { menuDbMessage } from "@/lib/menu-errors";
import { createClient } from "@/lib/supabase/server";

import { MAX_ADDRESS } from "./limits";

// Owner only. The restaurant comes from the owner's staff record. The
// signed-in owner's own client is used, so the security rules apply too.
export async function saveRestaurant(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getStaffContext();
  if (!ctx) return { error: "You were signed out. Please sign in again." };
  if (ctx.role !== "owner") return { error: "Only the owner can change restaurant details." };

  const name = text(formData, "name").trim().replace(/\s+/g, " ");
  const address = text(formData, "address").trim().replace(/[ \t]+/g, " ");
  const gstinInput = text(formData, "gstin");
  const values = { name, address, gstin: gstinInput };

  if (!name) return { error: "Type the restaurant name.", values };
  if (name.length > 80) return { error: "Keep the name under 80 letters.", values };
  if (address.length > MAX_ADDRESS) return { error: `Keep the address under ${MAX_ADDRESS} letters.`, values };
  // Small letters and spaces are fixed for the owner, not refused.
  const gstin = checkGstin(gstinInput);
  if (!gstin.ok) return { error: gstin.error, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("restaurants")
    .update({ name, address, gstin: gstin.gstin })
    .eq("id", ctx.restaurantId)
    .select("id");
  if (error) return { error: menuDbMessage(error, "save restaurant"), values };
  if (!data?.length) return { error: "Your restaurant was not found. Please refresh the page.", values };

  revalidatePath("/dashboard", "layout"); // the header shows the name
  return {
    notice: "Saved. New bills use these details. Bills already paid keep the details they were printed with.",
    values: { name, address, gstin: gstin.gstin },
  };
}
