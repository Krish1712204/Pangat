"use server";

import { redirect } from "next/navigation";

import { authMessage, errorCode } from "@/lib/auth/errors";
import { siteOrigin } from "@/lib/auth/origin";
import { emailProblem, passwordProblem } from "@/lib/auth/password";
import { safeNext } from "@/lib/auth/safe-next";
import { text, type FormState } from "@/lib/form-state";
import { setOwnPassword } from "@/lib/staff-admin";
import { createClient } from "@/lib/supabase/server";
import { APP_NAME } from "@/lib/brand";

// All of these run on our server with the person's own Supabase client.
// Passwords are never logged and never sent back to the browser.

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email").trim().toLowerCase();
  const password = text(formData, "password");
  const next = safeNext(text(formData, "next"));
  const values = { email };

  if (!email || !password) return { error: "Enter your email and password.", values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code !== "invalid_credentials") {
      console.error("[auth] sign in failed:", errorCode(error));
    }
    return { error: authMessage(error), values };
  }

  if (data.user?.app_metadata?.must_set_password === true) redirect("/set-password");
  redirect(next);
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email").trim().toLowerCase();
  const password = text(formData, "password");
  const values = { email };

  const problem = emailProblem(email) ?? passwordProblem(password);
  if (problem) return { error: problem, values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await siteOrigin()}/auth/confirm?next=/dashboard` },
  });
  if (error) {
    console.error("[auth] sign up failed:", errorCode(error));
    return { error: authMessage(error), values };
  }

  // "Confirm email" is off, so we are signed in straight away.
  if (data.session) redirect("/dashboard");

  // If "Confirm email" is turned on later, the person must click the email link.
  return {
    notice: "Check your email and tap the link to finish creating your account.",
    values,
  };
}

export async function forgotPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email").trim().toLowerCase();
  const values = { email };

  const problem = emailProblem(email);
  if (problem) return { error: problem, values };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/confirm?next=/set-password`,
  });

  if (error) {
    const code = errorCode(error);
    console.error("[auth] reset email failed:", code);
    if (code.startsWith("over_") || error.status === 429) {
      return { error: authMessage(error), values };
    }
  }

  // Same answer whether or not the account exists.
  return {
    notice:
      `If this email has a ${APP_NAME} account, we sent a link to set a new password. Open it on this phone or computer.`,
    values,
  };
}

export async function setPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = text(formData, "password");
  const confirm = text(formData, "confirm");

  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== confirm) return { error: "The two passwords do not match." };

  const result = await setOwnPassword(password);
  if (!result.ok) return { error: result.error };

  redirect("/dashboard");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  // "local" = only this phone or computer, not every device.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error("[auth] sign out failed:", errorCode(error));
  redirect("/sign-in");
}
