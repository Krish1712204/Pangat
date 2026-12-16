import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Notice } from "@/components/ui";
import { emailLinkBase } from "@/lib/auth/origin";
import { RESET_NOT_READY } from "@/lib/auth/signup-gate";

import { FormSkeleton } from "../form-skeleton";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-3xl">Forgot password</h1>
      <p className="mt-1 text-mute">
        We will email you a link to set a new password.
      </p>
      <div className="mt-6">
        <Suspense fallback={<FormSkeleton rows={1} />}>
          <ResetOrNotReady />
        </Suspense>
      </div>
      <p className="mt-6 text-center">
        <Link href="/sign-in" className="font-medium text-pri underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </>
  );
}

// No SITE_URL: the email's link would be wrong, so offer no form. The action checks again.
async function ResetOrNotReady() {
  await connection();
  if (emailLinkBase() === null) return <Notice tone="info">{RESET_NOT_READY}</Notice>;
  return <ForgotPasswordForm />;
}
