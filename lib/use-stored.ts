"use client";

import { useCallback, useSyncExternalStore } from "react";

// State kept in this device's localStorage: the guest's cart and unanswered
// order, and the kitchen's chosen station, survive a refresh. If storage is
// blocked (private mode, full), it still works for this page, in memory.

const listeners = new Map<string, Set<() => void>>();
const memory = new Map<string, string | null>();
const parsed = new Map<string, { raw: string | null; value: unknown }>();

function readRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function notify(key: string) {
  listeners.get(key)?.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  // Another tab on this device changed it.
  window.addEventListener("storage", (event) => {
    if (event.key && listeners.has(event.key)) {
      memory.delete(event.key);
      notify(event.key);
    }
  });
}

export function useStored<T>(key: string, read: (value: unknown) => T, fallback: T) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      return () => set.delete(listener);
    },
    [key],
  );

  const getSnapshot = useCallback((): T => {
    const raw = readRaw(key);
    const hit = parsed.get(key);
    if (hit && hit.raw === raw) return hit.value as T;
    let value = fallback;
    if (raw !== null) {
      try {
        value = read(JSON.parse(raw));
      } catch {
        value = fallback;
      }
    }
    parsed.set(key, { raw, value });
    return value;
  }, [key, read, fallback]);

  const value = useSyncExternalStore(subscribe, getSnapshot, () => fallback);

  const setValue = useCallback(
    (next: T | ((previous: T) => T)) => {
      const previous = getSnapshot();
      const resolved = typeof next === "function" ? (next as (p: T) => T)(previous) : next;
      const raw = resolved === null ? null : JSON.stringify(resolved);
      memory.set(key, raw);
      parsed.set(key, { raw, value: resolved });
      try {
        if (raw === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, raw);
      } catch {
        // Storage blocked: keep it in memory for this page.
      }
      notify(key);
    },
    [key, getSnapshot],
  );

  return [value, setValue] as const;
}
