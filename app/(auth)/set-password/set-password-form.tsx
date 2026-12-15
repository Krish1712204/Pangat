"use client";

import { useActionState } from "react";

import { PasswordField, SubmitButton } from "@/components/form-bits";
import { Notice } from "@/components/ui";
import { emptyForm } from "@/lib/form-state";

import { setPassword } from "../actions";

export function SetPasswordForm() {
  const [state, action] = useActionState(setPassword, emptyForm);

  return (
    <form action={action} className="grid gap-4" noValidate>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}

      <PasswordField id="password" name="password" label="New password" autoComplete="new-password" />
      <PasswordField
        id="confirm"
        name="confirm"
        label="Type it again"
        autoComplete="new-password"
        showRule={false}
      />

      <SubmitButton pendingText="Saving…" className="w-full">
        Save password
      </SubmitButton>
    </form>
  );
}
