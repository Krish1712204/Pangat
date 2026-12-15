"use server";

import { redirect } from "next/navigation";

import { getCurrentUser, hasRestaurant } from "@/lib/auth/session";
import { text, type FormState } from "@/lib/form-state";
import { SLUG_PATTERN, SLUG_RULE } from "@/lib/slug";
import { createClient } from "@/lib/supabase/server";

export async function createRestaurant(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = text(formData, "name").trim();
  const slug = text(formData, "slug").trim().toLowerCase();
  const values = { name, slug };

  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (user.mustSetPassword) redirect("/set-password");
  if (await hasRestaurant(user.id)) redirect("/dashboard");

  if (!name) return { error: "Enter your restaurant name.", values };
  if (name.length > 80) return { error: "The name can have at most 80 characters.", values };
  if (!SLUG_PATTERN.test(slug)) return { error: `Web name: ${SLUG_RULE}`, values };

  // create_restaurant runs as the signed-in person and makes them the owner.
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_restaurant", { p_name: name, p_slug: slug });

  if (error) {
    console.error("[setup] create_restaurant failed:", error.code);
    if (error.code === "23505") {
      return { error: "That web name is taken. Try another.", values };
    }
    if (error.code === "23514") {
      return { error: `Check the name and web name. Web name: ${SLUG_RULE}`, values };
    }
    return { error: "Could not save your restaurant. Please try again.", values };
  }

  redirect("/dashboard");
}
