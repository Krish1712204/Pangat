import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Notice } from "@/components/ui";
import { authSettings, emailLinkBase } from "@/lib/auth/origin";
import { signUpGate } from "@/lib/auth/signup-gate";

import { FormSkeleton } from "../form-skeleton";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="text-3xl">Create an account</h1>
      <p className="mt-1 text-mute">
        For restaurant owners. Staff get their login from the owner.
      </p>
      <div className="mt-6">
        <Suspense fallback={<FormSkeleton rows={2} />}>
          <SignUpOrClosed />
        </Suspense>
      </div>
      <p className="mt-6 text-center text-mute">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-medium text-pri underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </>
  );
}

// Asks Supabase on each visit (remembered for about a minute) whether new
// accounts are allowed. The sign-up action checks again on the server.
async function SignUpOrClosed() {
  await connection();
  const gate = signUpGate(await authSettings(), emailLinkBase() !== null);
  if (!gate.open) return <Notice tone="info">{gate.message}</Notice>;
  return <SignUpForm />;
}
