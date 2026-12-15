"use client";

import { primaryButtonClass, secondaryButtonClass } from "@/components/ui";

import type { LiveState } from "./use-live";

/** The "Live" dot, and the sound button beside it. */
export function LiveBar({
  live,
  loadFailed,
  soundOn,
  onSound,
  large = false,
}: {
  live: LiveState;
  loadFailed: boolean;
  soundOn: boolean;
  onSound: () => void;
  /** Bigger button, for the kitchen. */
  large?: boolean;
}) {
  const ok = live === "live" && !loadFailed;
  return (
    <>
      <span className="flex items-center gap-2 text-sm text-mute" role="status">
        <span aria-hidden="true" className={`size-2.5 rounded-full ${ok ? "bg-veg" : live === "connecting" ? "bg-line" : "bg-non"}`} />
        {ok ? "Live" : live === "connecting" ? "Connecting…" : "Not live"}
      </span>
      <button
        type="button"
        className={`${soundOn ? secondaryButtonClass : primaryButtonClass} ${large ? "min-h-14 text-lg" : ""}`}
        onClick={onSound}
        aria-pressed={soundOn}
      >
        {soundOn ? "Sound on" : "Turn on sound"}
      </button>
    </>
  );
}

/** Shown when live updates or the last load failed. */
export function LiveDown({ live, loadFailed, what }: { live: LiveState; loadFailed: boolean; what: string }) {
  if (live !== "down" && !loadFailed) return null;
  return (
    <div role="alert" className="mt-3 rounded-2xl bg-non px-4 py-3 text-white">
      <p className="font-bold">Live updates are not working.</p>
      <p>This screen checks for changes every 30 seconds. Check the internet. {what} may show late.</p>
    </div>
  );
}
