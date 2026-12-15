"use client";

import Image from "next/image";
import { useOptimistic, useState, useTransition } from "react";

import { inputClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import type { ActionResult } from "@/lib/menu-types";

import { setDishAvailable } from "./actions";

export const smallButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-line bg-bg px-3 text-sm font-medium text-ink disabled:cursor-not-allowed disabled:opacity-50";

/** The green or red square-and-dot mark from the demo. */
export function VegMark({ veg }: { veg: boolean }) {
  return (
    <span
      role="img"
      aria-label={veg ? "Veg" : "Non-veg"}
      className={`relative mr-1.5 inline-block size-3.5 shrink-0 rounded-[3px] border-2 align-[-1px] after:absolute after:inset-[2px] after:rounded-full after:content-[''] ${
        veg ? "border-veg after:bg-veg" : "border-non after:bg-non"
      }`}
    />
  );
}

export function DishThumb({ url, size = 56 }: { url: string | null; size?: number }) {
  if (url) {
    return (
      <Image
        src={url}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="shrink-0 rounded-[14px] bg-soft object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-[14px] bg-soft text-mute"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" width={size / 2.4} height={size / 2.4} fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="4.5" />
      </svg>
    </div>
  );
}

/** Available / Sold out, like the demo's switch. Owner, counter and kitchen. */
export function AvailableSwitch({
  id,
  name,
  available,
  onResult,
}: {
  id: string;
  name: string;
  available: boolean;
  onResult: (result: ActionResult) => void;
}) {
  const [shown, setShown] = useOptimistic(available);
  const [pending, startTransition] = useTransition();

  return (
    <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-sm whitespace-nowrap">
      <input
        type="checkbox"
        role="switch"
        checked={shown}
        disabled={pending}
        aria-label={`${name} available`}
        onChange={(event) => {
          const next = event.target.checked;
          startTransition(async () => {
            setShown(next);
            try {
              onResult(await setDishAvailable(id, next));
            } catch {
              onResult({ ok: false, error: "Could not reach the server. Check your internet and try again." });
            }
          });
        }}
        className="relative m-0 h-[26px] w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-line transition-colors after:absolute after:top-[2px] after:left-[2px] after:size-5 after:rounded-full after:bg-white after:transition-[left] after:content-[''] checked:bg-veg checked:after:left-[22px] disabled:cursor-wait"
      />
      <span className="w-[60px]">{shown ? "Available" : "Sold out"}</span>
    </label>
  );
}

/** A name with a Rename button that turns into a small form. */
export function InlineRename({
  value,
  what,
  maxLength,
  onSave,
  children,
}: {
  value: string;
  what: string;
  maxLength: number;
  onSave: (name: string) => Promise<ActionResult>;
  children: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!editing) {
    return (
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {children}
        <button type="button" className={smallButtonClass} onClick={() => setEditing(true)} aria-label={`Rename ${value}`}>
          Rename
        </button>
      </div>
    );
  }

  return (
    <form
      className="grid min-w-0 flex-1 basis-64 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name") ?? "");
        startTransition(async () => {
          try {
            const result = await onSave(name);
            if (result.ok) {
              setEditing(false);
              setError(null);
            } else {
              setError(result.error);
            }
          } catch {
            setError("Could not reach the server. Check your internet and try again.");
          }
        });
      }}
    >
      <div className="flex flex-wrap gap-2">
        <input
          name="name"
          defaultValue={value}
          maxLength={maxLength}
          required
          autoFocus
          aria-label={`New name for ${what} ${value}`}
          aria-invalid={error ? true : undefined}
          className={`${inputClass} min-w-0 flex-1 basis-40`}
        />
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          disabled={pending}
          className={secondaryButtonClass}
          onClick={() => {
            setEditing(false);
            setError(null);
          }}
        >
          Cancel
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-non">
          {error}
        </p>
      ) : null}
    </form>
  );
}
