"use client";

import { useCallback, useEffect, useState } from "react";

import { clockOffset, serverTime } from "@/lib/server-clock";

// The server's time, ticking on. Never read during render (the page is
// first drawn on the server), so it is null until the screen has loaded.

/**
 * initialServerNow: the server's time sent with the first data.
 * Call sync() with the server's time from every later load.
 */
export function useServerClock(initialServerNow: number, tickMs = 15_000) {
  const [first] = useState(initialServerNow);
  const [offset, setOffset] = useState<number | null>(null);
  const [deviceNow, setDeviceNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setDeviceNow(Date.now());
    const start = setTimeout(() => {
      setOffset((known) => known ?? clockOffset(first, Date.now()));
      tick();
    }, 0);
    const every = setInterval(tick, tickMs);
    return () => {
      clearTimeout(start);
      clearInterval(every);
    };
  }, [first, tickMs]);

  const sync = useCallback((serverNow: number) => {
    const device = Date.now();
    setOffset(clockOffset(serverNow, device));
    setDeviceNow(device);
  }, []);

  return { now: offset === null || deviceNow === null ? null : serverTime(deviceNow, offset), sync };
}
