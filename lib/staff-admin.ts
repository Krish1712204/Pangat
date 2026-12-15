import "server-only";

import { getCurrentUser, getStaffContext } from "@/lib/auth/session";
import { authMessage, errorCode } from "@/lib/auth/errors";
import type { Role } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { APP_NAME } from "@/lib/brand";

// THE ONLY PLACE THAT USES THE SECRET KEY. See CLAUDE.md rule 5.
// - listStaff, addStaff, removeStaff: first check on the server that the caller
//   is the owner. The restaurant always comes from the caller's own staff row,
//   never from the browser.
// - setOwnPassword: clears only the caller's own "must set own password" mark,
//   and only after their password was changed.
// Never log passwords or keys: only error codes.

type StaffAppMetadata = {
  must_set_password?: boolean;
  created_by_restaurant?: string;
};

export type StaffMember = {
  userId: string;
  email: string;
  role: Role;
  isYou: boolean;
  waitingForFirstSignIn: boolean;
};

export type Result<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ownerContext() {
  const ctx = await getStaffContext();
  return ctx && ctx.role === "owner" ? ctx : null;
}

export async function listStaff(): Promise<Result<{ staff: StaffMember[] }>> {
  const owner = await ownerContext();
  if (!owner) return { ok: false, error: "Only the owner can see the staff list." };

  // Rows are read with the owner's own client, so the security rules apply.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff")
    .select("user_id, role")
    .eq("restaurant_id", owner.restaurantId);
  if (error) {
    console.error("[staff] list failed:", error.code);
    return { ok: false, error: "Could not load your staff. Please try again." };
  }

  // Emails live in Supabase Auth, which only the secret key can read.
  const admin = createAdminClient();
  const rows = (data ?? []) as { user_id: string; role: Role }[];
  const staff = await Promise.all(
    rows.map(async (row): Promise<StaffMember> => {
      const { data: found, error: e } = await admin.auth.admin.getUserById(row.user_id);
      if (e) console.error("[staff] could not read a user:", errorCode(e));
      const meta = (found?.user?.app_metadata ?? {}) as StaffAppMetadata;
      return {
        userId: row.user_id,
        email: found?.user?.email ?? "Unknown email",
        role: row.role,
        isYou: row.user_id === owner.id,
        waitingForFirstSignIn: meta.must_set_password === true,
      };
    }),
  );

  const order: Record<Role, number> = { owner: 0, counter: 1, kitchen: 2 };
  staff.sort((a, b) => order[a.role] - order[b.role] || a.email.localeCompare(b.email));
  return { ok: true, staff };
}

export async function addStaff(input: {
  email: string;
  role: "counter" | "kitchen";
  password: string;
}): Promise<Result> {
  const owner = await ownerContext();
  if (!owner) return { ok: false, error: "Only the owner can add staff." };

  const admin = createAdminClient();
  const appMetadata: StaffAppMetadata = {
    must_set_password: true,
    created_by_restaurant: owner.restaurantId,
  };

  const { data, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true, // the owner vouches for them: they can sign in now
    app_metadata: appMetadata,
  });

  if (error || !data.user) {
    const code = errorCode(error);
    if (code === "email_exists" || code === "user_already_exists") {
      return {
        ok: false,
        error:
          `This email already has a ${APP_NAME} account, so it was not added. Their password was not changed.`,
      };
    }
    console.error("[staff] create user failed:", code);
    if (code === "weak_password" || code === "email_address_invalid") {
      return { ok: false, error: authMessage(error) };
    }
    return { ok: false, error: "Could not add this person. Please try again." };
  }

  const { error: insertError } = await admin
    .from("staff")
    .insert({ restaurant_id: owner.restaurantId, user_id: data.user.id, role: input.role });

  if (insertError) {
    console.error("[staff] insert failed:", insertError.code);
    // Undo, so we never leave a login that works nowhere.
    const { error: undoError } = await admin.auth.admin.deleteUser(data.user.id);
    if (undoError) console.error("[staff] undo failed:", errorCode(undoError));
    return { ok: false, error: "Could not add this person. Please try again." };
  }

  return { ok: true };
}

export async function removeStaff(
  userId: string,
): Promise<Result<{ email: string; loginDeleted: boolean }>> {
  const owner = await ownerContext();
  if (!owner) return { ok: false, error: "Only the owner can remove staff." };
  if (!UUID.test(userId)) return { ok: false, error: "This person was not found." };
  if (userId === owner.id) return { ok: false, error: "You cannot remove yourself." };

  const admin = createAdminClient();

  // Only counter or kitchen staff of THIS restaurant. Owners are never removed here.
  const { data: removed, error } = await admin
    .from("staff")
    .delete()
    .eq("restaurant_id", owner.restaurantId)
    .eq("user_id", userId)
    .in("role", ["counter", "kitchen"])
    .select("user_id");

  if (error) {
    console.error("[staff] remove failed:", error.code);
    return { ok: false, error: "Could not remove this person. Please try again." };
  }
  if (!removed?.length) {
    return { ok: false, error: "This person is not on your staff, or is an owner." };
  }

  const { data: found } = await admin.auth.admin.getUserById(userId);
  const email = found?.user?.email ?? "This person";
  const meta = (found?.user?.app_metadata ?? {}) as StaffAppMetadata;

  // Delete the login only if WE created it and they work nowhere else.
  let loginDeleted = false;
  if (found?.user && meta.created_by_restaurant === owner.restaurantId) {
    const { count, error: countError } = await admin
      .from("staff")
      .select("user_id", { count: "exact", head: true })
      .eq("user_id", userId);

    if (countError) {
      console.error("[staff] could not count other jobs:", countError.code);
    } else if (count === 0) {
      const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
      if (deleteError) console.error("[staff] delete login failed:", errorCode(deleteError));
      else loginDeleted = true;
    }
  }

  return { ok: true, email, loginDeleted };
}

// Changes the signed-in person's own password, then clears their own mark.
export async function setOwnPassword(password: string): Promise<Result> {
  const user = await getCurrentUser(); // verified with getClaims()
  if (!user) return { ok: false, error: "You were signed out. Please sign in again." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    console.error("[auth] password change failed:", errorCode(error));
    return { ok: false, error: authMessage(error) };
  }

  if (user.mustSetPassword) {
    const admin = createAdminClient();
    const { data: found, error: readError } = await admin.auth.admin.getUserById(user.id);
    if (readError || !found.user) {
      console.error("[auth] could not read own user:", errorCode(readError));
      return {
        ok: false,
        error: "Your password was saved, but we could not finish. Please sign in again with your new password.",
      };
    }
    const { error: clearError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...found.user.app_metadata, must_set_password: false },
    });
    if (clearError) {
      console.error("[auth] could not clear mark:", errorCode(clearError));
      return {
        ok: false,
        error: "Your password was saved, but we could not finish. Please sign in again with your new password.",
      };
    }
  }

  // New login token, so it no longer carries the old mark.
  const { error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) console.error("[auth] refresh failed:", errorCode(refreshError));

  return { ok: true };
}
