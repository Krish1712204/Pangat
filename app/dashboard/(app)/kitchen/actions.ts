"use server";

import { getStaffContext } from "@/lib/auth/session";
import { actionFailure } from "@/lib/counter-logic";
import type { ActionResult } from "@/lib/counter-types";
import { isUuid } from "@/lib/guest-cart";
import { STATUSES } from "@/lib/kitchen-logic";
import { rolesFor } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

// Owner, counter and kitchen staff. Checks the role on the server, takes the
// restaurant from the staff record, checks the ticket belongs to it, then
// moves it only through move_kot.

/**
 * from: the status the cook SAW. move_kot moves the ticket only if it is
 * still there, so a double tap or a second tablet cannot skip a step.
 */
export async function moveTicket(kotId: unknown, from: unknown): Promise<ActionResult> {
  const ctx = await getStaffContext();
  if (!ctx) return { ok: false, error: "You were signed out. Please sign in again." };
  if (!rolesFor("kitchen").includes(ctx.role)) return { ok: false, error: "Only the owner, counter and kitchen staff can do this." };
  if (!isUuid(kotId) || !STATUSES.includes(from as (typeof STATUSES)[number])) {
    return { ok: false, error: "This screen is out of date. It will refresh now." };
  }

  const supabase = await createClient();
  const ours = await supabase.from("kots").select("id").eq("id", kotId).eq("restaurant_id", ctx.restaurantId).maybeSingle();
  if (ours.error) return actionFailure(ours.error);
  if (!ours.data) return { ok: false, error: "This ticket is no longer here. The screen will refresh now." };

  const { error } = await supabase.rpc("move_kot", { p_kot: kotId, p_from: from });
  if (error) return actionFailure(error);
  return { ok: true };
}
