"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/form-bits";
import { Field, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form-state";

import { saveRestaurant } from "./actions";
import { MAX_ADDRESS } from "./limits";

export function SettingsForm({ initial }: { initial: { name: string; address: string; gstin: string } }) {
  const [state, action] = useActionState<FormState, FormData>(saveRestaurant, {});
  const values = state.values ?? initial;

  return (
    <form action={action} className="mt-4 grid gap-4 rounded-[14px] bg-soft p-4" noValidate>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}
      {state.notice ? <Notice tone="ok">{state.notice}</Notice> : null}

      <Field label="Restaurant name" htmlFor="r-name">
        <input id="r-name" name="name" required maxLength={80} defaultValue={values.name} key={`n${values.name}`} className={inputClass} />
      </Field>

      <Field label="Address" htmlFor="r-address" hint="Printed on every bill.">
        <textarea
          id="r-address"
          name="address"
          rows={3}
          maxLength={MAX_ADDRESS}
          defaultValue={values.address}
          key={`a${values.address}`}
          aria-describedby="r-address-hint"
          className={`${inputClass} py-2`}
        />
      </Field>

      <Field label="GSTIN" htmlFor="r-gstin" hint="15 characters, like 27AAPFU0939F1ZV. Leave empty if you have none.">
        <input
          id="r-gstin"
          name="gstin"
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          defaultValue={values.gstin}
          key={`g${values.gstin}`}
          aria-describedby="r-gstin-hint"
          className={`${inputClass} font-mono uppercase`}
        />
      </Field>

      <SubmitButton pendingText="Saving…" className="w-full sm:w-auto sm:justify-self-start">
        Save details
      </SubmitButton>
    </form>
  );
}
