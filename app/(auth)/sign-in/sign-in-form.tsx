"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";

import { PasswordField, SubmitButton } from "@/components/form-bits";
import { Field, Notice, inputClass } from "@/components/ui";
import { emptyForm } from "@/lib/form-state";

import { signIn } from "../actions";

export function SignInForm() {
  const params = useSearchParams();
  const [state, action] = useActionState(signIn, emptyForm);
  const linkFailed = params.get("error") === "link";

  return (
    <form action={action} className="grid gap-4" noValidate>
      {linkFailed && !state.error ? (
        <Notice tone="error">
          This link has expired or was already used. Please sign in, or ask for a new link.
        </Notice>
      ) : null}
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}

      <input type="hidden" name="next" value={params.get("next") ?? ""} />

      <Field label="Email" htmlFor="email">
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          defaultValue={state.values?.email ?? ""}
          className={inputClass}
        />
      </Field>

      <PasswordField
        id="password"
        name="password"
        label="Password"
        autoComplete="current-password"
        showRule={false}
      />

      <SubmitButton pendingText="Signing in…" className="w-full">
        Sign in
      </SubmitButton>
    </form>
  );
}
