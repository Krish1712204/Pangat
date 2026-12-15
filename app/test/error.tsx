"use client";

import { useEffect } from "react";

export default function TestError({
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
    <main className="flex-1">
      <header className="bg-haldi text-[#2b0c18] px-5 py-3 flex items-center gap-4 min-h-[60px]">
        <h1 className="text-[26px]">Pangat</h1>
        <p className="font-medium flex-1">Database connection test</p>
      </header>
      <div className="mx-auto max-w-xl px-4 py-6">
        <div role="alert" className="rounded-2xl bg-soft p-4">
          <h2 className="text-2xl">The test could not run</h2>
          <p className="text-mute">
            Something went wrong on our server. Check the terminal running{" "}
            <code>npm run dev</code> for details, then try again.
          </p>
        </div>
        <button
          type="button"
          onClick={() => retry()}
          className="mt-6 min-h-11 rounded-[10px] bg-pri px-4 font-bold text-onpri"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
