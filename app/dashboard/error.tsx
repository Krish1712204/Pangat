"use client";

import Link from "next/link";
import { useEffect } from "react";

import { primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";

export default function DashboardError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex min-h-[60px] items-center bg-haldi px-5 text-[#2b0c18]">
        <span className="font-display text-[26px] font-bold">{APP_NAME}</span>
      </div>
      <div className="mx-auto w-full max-w-xl px-4 py-8">
        <div role="alert" className="rounded-2xl bg-soft p-4">
          <h1 className="text-2xl">Something went wrong</h1>
          <p className="mt-1 text-mute">
            We could not load this screen. Check your internet, then try again.
          </p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => retry()} className={primaryButtonClass}>
            Try again
          </button>
          <Link href="/sign-in" className={secondaryButtonClass}>
            Go to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
