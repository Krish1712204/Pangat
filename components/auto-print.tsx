"use client";

import { useEffect } from "react";

/** Opens the print window once, after the fonts have loaded. */
export function AutoPrint() {
  useEffect(() => {
    let stopped = false;
    const timer = setTimeout(() => {
      void document.fonts.ready.then(() => {
        if (!stopped) window.print();
      });
    }, 300);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
  return null;
}
