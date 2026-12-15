import type { Metadata } from "next";
import Link from "next/link";

import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create an account · Pangat" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="text-3xl">Create an account</h1>
      <p className="mt-1 text-mute">
        For restaurant owners. Staff get their login from the owner.
      </p>
      <div className="mt-6">
        <SignUpForm />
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
