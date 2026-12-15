"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";

import { SubmitButton } from "@/components/form-bits";
import { Field, Notice, inputClass } from "@/components/ui";
import { emptyForm } from "@/lib/form-state";

import { forgotPassword } from "../actions";

export function ForgotPasswordForm() {
  const params = useSearchParams();
  const [state, action] = useActionState(forgotPassword, emptyForm);
  const linkFailed = params.get("error") === "link";

  if (state.notice) return <Notice tone="ok">{state.notice}</Notice>;

  return (
    <form action={action} className="grid gap-4" noValidate>
      {linkFailed && !state.error ? (
        <Notice tone="error">
          This link has expired, was already used, or was opened in a different browser. Ask for a new one below.
        </Notice>
      ) : null}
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

      <SubmitButton pendingText="Sending…" className="w-full">
        Send link
      </SubmitButton>
    </form>
  );
}
