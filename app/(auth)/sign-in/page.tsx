import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormSkeleton } from "../form-skeleton";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in · Pangat" };

export default function SignInPage() {
  return (
    <>
      <h1 className="text-3xl">Sign in</h1>
      <p className="mt-1 text-mute">For restaurant owners and staff.</p>
      <div className="mt-6">
        <Suspense fallback={<FormSkeleton />}>
          <SignInForm />
        </Suspense>
      </div>
      <div className="mt-6 grid gap-2 text-center">
        <Link href="/forgot-password" className="font-medium text-pri underline underline-offset-4">
          Forgot password?
        </Link>
        <p className="text-mute">
          New restaurant?{" "}
          <Link href="/sign-up" className="font-medium text-pri underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </div>
    </>
  );
}
