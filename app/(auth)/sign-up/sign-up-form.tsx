"use client";

import { useActionState } from "react";

import { PasswordField, SubmitButton } from "@/components/form-bits";
import { Field, Notice, inputClass } from "@/components/ui";
import { emptyForm } from "@/lib/form-state";

import { signUp } from "../actions";

export function SignUpForm() {
  const [state, action] = useActionState(signUp, emptyForm);

  if (state.notice) return <Notice tone="ok">{state.notice}</Notice>;

  return (
    <form action={action} className="grid gap-4" noValidate>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}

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

      <PasswordField id="password" name="password" label="Password" autoComplete="new-password" />

      <SubmitButton pendingText="Creating account…" className="w-full">
        Create account
      </SubmitButton>
    </form>
  );
}
