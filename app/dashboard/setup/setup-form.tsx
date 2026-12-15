"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/components/form-bits";
import { Field, Notice, inputClass } from "@/components/ui";
import { emptyForm } from "@/lib/form-state";
import { SLUG_RULE, slugify } from "@/lib/slug";

import { createRestaurant } from "./actions";

export function SetupForm() {
  const [state, action] = useActionState(createRestaurant, emptyForm);
  const [name, setName] = useState(state.values?.name ?? "");
  const [slug, setSlug] = useState(state.values?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(false);

  return (
    <form action={action} className="grid gap-4" noValidate>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}

      <Field label="Restaurant name" htmlFor="name">
        <input
          id="name"
          name="name"
          required
          maxLength={80}
          autoComplete="organization"
          placeholder="Example: Kokam Kitchen"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugEdited) setSlug(slugify(e.target.value));
          }}
          className={inputClass}
        />
      </Field>

      <Field label="Web name" htmlFor="slug" hint={`Used in your table QR links. ${SLUG_RULE}`}>
        <input
          id="slug"
          name="slug"
          required
          minLength={2}
          maxLength={40}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="kokam-kitchen"
          aria-describedby="slug-hint"
          value={slug}
          onChange={(e) => {
            setSlugEdited(true);
            setSlug(e.target.value.toLowerCase());
          }}
          className={inputClass}
        />
      </Field>

      <SubmitButton pendingText="Saving…" className="w-full">
        Save and continue
      </SubmitButton>
    </form>
  );
}
