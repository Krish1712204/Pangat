"use client";

import { useState, type Ref } from "react";
import { useFormStatus } from "react-dom";

import { MIN_PASSWORD, MAX_PASSWORD, PASSWORD_RULE } from "@/lib/auth/password";
import { inputClass, primaryButtonClass } from "@/components/ui";

export function SubmitButton({
  children,
  pendingText,
  className = "",
}: {
  children: React.ReactNode;
  pendingText: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      className={`${primaryButtonClass} ${className}`}
    >
      {pending ? pendingText : children}
    </button>
  );
}

// Password box with Show / Hide and the 8 character rule under it.
export function PasswordField({
  id,
  name,
  label,
  autoComplete,
  showRule = true,
  inputRef,
}: {
  id: string;
  name: string;
  label: string;
  autoComplete: "current-password" | "new-password" | "off";
  showRule?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          required
          minLength={showRule ? MIN_PASSWORD : undefined}
          maxLength={MAX_PASSWORD}
          autoComplete={autoComplete}
          aria-describedby={showRule ? `${id}-hint` : undefined}
          className={inputClass}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-controls={id}
          aria-pressed={visible}
          className="min-h-11 shrink-0 rounded-[10px] border border-line px-3 text-sm font-medium"
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {showRule ? (
        <p id={`${id}-hint`} className="text-sm text-mute">
          {PASSWORD_RULE}
        </p>
      ) : null}
    </div>
  );
}
