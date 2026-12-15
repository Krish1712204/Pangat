import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import type { Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string;
  mustSetPassword: boolean;
};

export type StaffContext = CurrentUser & {
  restaurantId: string;
  restaurantName: string;
  role: Role;
};

const ROLE_ORDER: Record<Role, number> = { owner: 0, counter: 1, kitchen: 2 };

// The signed-in person, checked with getClaims() (verifies the token).
// Never uses getSession(). Runs once per request.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    mustSetPassword: claims.app_metadata?.must_set_password === true,
  };
});

// Where this person works, read with THEIR client so the security rules apply.
// One login can work at several restaurants: for now we use one of them,
// preferring owner, then counter, then kitchen.
const getMembership = cache(async (userId: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff")
    .select("restaurant_id, role, restaurants(name)")
    .eq("user_id", userId);

  if (error) {
    console.error("[auth] could not read staff row:", error.code);
    throw new Error("Could not load your restaurant.");
  }

  type Row = {
    restaurant_id: string;
    role: Role;
    restaurants: { name: string } | null;
  };
  const rows = ((data ?? []) as unknown as Row[]).sort(
    (a, b) =>
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      (a.restaurants?.name ?? "").localeCompare(b.restaurants?.name ?? ""),
  );
  const first = rows[0];
  if (!first) return null;
  return {
    restaurantId: first.restaurant_id,
    restaurantName: first.restaurants?.name ?? "Your restaurant",
    role: first.role,
  };
});

// For server actions: returns null instead of redirecting.
export async function getStaffContext(): Promise<StaffContext | null> {
  const user = await getCurrentUser();
  if (!user || user.mustSetPassword) return null;
  const membership = await getMembership(user.id);
  if (!membership) return null;
  return { ...user, ...membership };
}

export async function hasRestaurant(userId: string): Promise<boolean> {
  return (await getMembership(userId)) !== null;
}

// For pages: signed in, and has set their own password.
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (user.mustSetPassword) redirect("/set-password");
  return user;
}

// For dashboard pages: works at a restaurant, with one of the allowed roles.
export async function requireStaff(
  roles?: readonly Role[],
): Promise<StaffContext> {
  const user = await requireUser();
  const membership = await getMembership(user.id);
  if (!membership) redirect("/dashboard/setup");
  if (roles && !roles.includes(membership.role)) {
    redirect("/dashboard/no-access");
  }
  return { ...user, ...membership };
}
