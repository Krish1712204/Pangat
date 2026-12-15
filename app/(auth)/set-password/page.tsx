import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCurrentUser } from "@/lib/auth/session";

import { signOut } from "../actions";
import { FormSkeleton } from "../form-skeleton";
import { SetPasswordForm } from "./set-password-form";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: "Set your password" };

export default function SetPasswordPage() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <SetPasswordContent />
    </Suspense>
  );
}

async function SetPasswordContent() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  return (
    <>
      <h1 className="text-3xl">
        {user.mustSetPassword ? "Choose your own password" : "Set a new password"}
      </h1>
      <p className="mt-1 text-mute">
        {user.mustSetPassword
          ? `Welcome to ${APP_NAME}. Your owner gave you a temporary password. Choose your own before you start.`
          : `For ${user.email}.`}
      </p>
      <div className="mt-6">
        <SetPasswordForm />
      </div>
      <form action={signOut} className="mt-6 text-center">
        <button type="submit" className="min-h-11 font-medium text-pri underline underline-offset-4">
          Not you? Sign out
        </button>
      </form>
    </>
  );
}
