"use client";

import { primaryButtonClass } from "@/components/ui";

export function PrintButton() {
  return (
    <button type="button" className={primaryButtonClass} onClick={() => window.print()}>
      Print
    </button>
  );
}
