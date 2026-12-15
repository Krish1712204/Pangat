"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Chime } from "./sound";

// "Turn on sound" for the counter and kitchen. Turning it on must happen from
// a tap (browsers allow sound only after one). While sound is on we also ask
// the tablet to keep its screen on, and ask again each time the tab comes
// back, because the browser lets go of that when the tab is hidden.

type WakeLock = { release: () => Promise<void> };
type WakeNavigator = Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLock> } };

function useScreenOn(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let lock: WakeLock | null = null;
    let stopped = false;

    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = (await (navigator as WakeNavigator).wakeLock?.request("screen")) ?? null;
        if (stopped) void next?.release();
        else lock = next;
      } catch {
        // Not allowed here: fine.
      }
    };
    const onVisible = () => void ask();

    void ask();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

/** repeatS: seconds between repeats while something still waits. */
export function useSound(repeatS: number) {
  const chime = useRef<Chime | null>(null);
  const [on, setOn] = useState(false);
  useScreenOn(on);
  useEffect(() => () => chime.current?.disable(), []);

  /** After every data load: how many things wait, and whether one is new. */
  const update = useCallback((waiting: number, fresh: boolean) => {
    chime.current?.update(waiting, fresh);
  }, []);

  /**
   * From a tap. waiting: how many things wait now, so repeats start at once.
   * Returns false if the browser did not allow sound.
   */
  async function toggle(waiting: number): Promise<boolean> {
    if (on) {
      chime.current?.disable();
      chime.current = null;
      setOn(false);
      return true;
    }
    chime.current ??= new Chime(repeatS);
    const ok = await chime.current.enable();
    setOn(ok);
    if (ok) chime.current.update(waiting, false);
    return ok;
  }

  return { on, toggle, update };
}
