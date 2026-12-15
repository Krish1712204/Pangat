"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Notice, primaryButtonClass } from "@/components/ui";

export function LoadError({ message }: { message: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="mt-4 grid gap-3">
      <Notice tone="error">{message}</Notice>
      <button
        type="button"
        disabled={pending}
        className={`${primaryButtonClass} justify-self-start`}
        onClick={() => startTransition(() => router.refresh())}
      >
        {pending ? "Loading…" : "Try again"}
      </button>
    </div>
  );
}
