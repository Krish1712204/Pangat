"use client";

import { useEffect, useRef } from "react";

// The tab title shows how many things wait, so a hidden tab still says
// "(2) New order" in the browser's tab bar.
export function useTitleCount(count: number, label: string) {
  const baseTitle = useRef<string | null>(null);
  useEffect(() => {
    baseTitle.current ??= document.title;
    document.title = count ? `(${count}) ${label} · ${baseTitle.current}` : baseTitle.current;
  }, [count, label]);
}
