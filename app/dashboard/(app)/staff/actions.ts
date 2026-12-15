"use server";

import { revalidatePath } from "next/cache";

import { emailProblem, passwordProblem } from "@/lib/auth/password";
import { text, type FormState } from "@/lib/form-state";
import { addStaff, removeStaff } from "@/lib/staff-admin";

// addStaff and removeStaff check on the server that the caller is the owner,
// and take the restaurant from the caller's own staff row, not from this form.

export type AddStaffState = FormState & {
  added?: { email: string; role: "counter" | "kitchen"; password: string };
};

export async function addStaffAction(
  _prev: AddStaffState,
  formData: FormData,
): Promise<AddStaffState> {
  const email = text(formData, "email").trim().toLowerCase();
  const roleInput = text(formData, "role");
  const password = text(formData, "password");
  const values = { email, role: roleInput };

  const problem = emailProblem(email);
  if (problem) return { error: problem, values };
  if (roleInput !== "counter" && roleInput !== "kitchen") {
    return { error: "Choose Counter or Kitchen.", values };
  }
  const passwordIssue = passwordProblem(password);
  if (passwordIssue) {
    return { error: passwordIssue.replace("Your password", "The temporary password"), values };
  }

  const result = await addStaff({ email, role: roleInput, password });
  if (!result.ok) return { error: result.error, values };

  revalidatePath("/dashboard/staff");
  // The owner typed this password and needs to read it once to pass it on.
  return { added: { email, role: roleInput, password } };
}

export async function removeStaffAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await removeStaff(text(formData, "userId"));
  if (!result.ok) return { error: result.error };

  revalidatePath("/dashboard/staff");
  return {
    notice: result.loginDeleted
      ? `${result.email} was removed, and their login was deleted.`
      : `${result.email} was removed from your restaurant.`,
  };
}
