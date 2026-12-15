"use client";

import { useActionState, useRef } from "react";

import { PasswordField, SubmitButton } from "@/components/form-bits";
import { Field, Notice, inputClass, secondaryButtonClass } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/roles";

import { addStaffAction, type AddStaffState } from "./actions";

// No 0/O or 1/l/I, so it is easy to read out loud or copy by hand.
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makePassword(length = 12) {
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

const initial: AddStaffState = {};

export function AddStaffForm() {
  const [state, action] = useActionState(addStaffAction, initial);
  const passwordRef = useRef<HTMLInputElement>(null);

  return (
    <div className="mt-3 grid gap-4">
      {state.added ? (
        <Notice tone="ok">
          <p className="font-bold">Added. Give these details to them:</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-mute">Email</dt>
            <dd className="break-all">{state.added.email}</dd>
            <dt className="text-mute">Temporary password</dt>
            <dd className="font-mono break-all">{state.added.password}</dd>
            <dt className="text-mute">Role</dt>
            <dd>{ROLE_LABEL[state.added.role]}</dd>
          </dl>
          <p className="mt-2 text-sm">
            They sign in at this website and must choose their own password first. This is the only time we show it.
          </p>
        </Notice>
      ) : null}

      <form action={action} className="grid gap-4 rounded-[14px] bg-soft p-4" noValidate>
        {state.error ? <Notice tone="error">{state.error}</Notice> : null}

        <Field label="Email" htmlFor="staff-email">
          <input
            id="staff-email"
            name="email"
            type="email"
            required
            autoComplete="off"
            inputMode="email"
            defaultValue={state.values?.email ?? ""}
            className={inputClass}
          />
        </Field>

        <fieldset className="grid gap-1">
          <legend className="font-medium">Role</legend>
          <div className="flex flex-wrap gap-x-6">
            {(["counter", "kitchen"] as const).map((role) => (
              <label key={role} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="role"
                  value={role}
                  required
                  defaultChecked={(state.values?.role ?? "counter") === role}
                  className="size-5 accent-[var(--pri)]"
                />
                {ROLE_LABEL[role]}
              </label>
            ))}
          </div>
        </fieldset>

        <PasswordField
          id="staff-password"
          name="password"
          label="Temporary password"
          autoComplete="off"
          inputRef={passwordRef}
        />
        <button
          type="button"
          className={`${secondaryButtonClass} justify-self-start`}
          onClick={() => {
            if (passwordRef.current) passwordRef.current.value = makePassword();
          }}
        >
          Make one for me
        </button>

        <SubmitButton pendingText="Adding…" className="w-full sm:w-auto sm:justify-self-start">
          Add staff
        </SubmitButton>
      </form>
    </div>
  );
}
