import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormSkeleton } from "../form-skeleton";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Forgot password · Pangat" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-3xl">Forgot password</h1>
      <p className="mt-1 text-mute">
        We will email you a link to set a new password.
      </p>
      <div className="mt-6">
        <Suspense fallback={<FormSkeleton rows={1} />}>
          <ForgotPasswordForm />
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
