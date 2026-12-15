import type { ReactNode } from "react";

// Styles copied from design/demo.html: 44px touch targets, 10px corners.
export const inputClass =
  "w-full min-h-11 rounded-[10px] border border-line bg-bg px-3 py-2 text-base text-ink placeholder:text-mute";

export const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-pri bg-pri px-4 py-1.5 font-bold text-onpri disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-line bg-bg px-4 py-1.5 font-medium text-ink disabled:cursor-not-allowed disabled:opacity-50";

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1">
      <label htmlFor={htmlFor} className="font-medium">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${htmlFor}-hint`} className="text-sm text-mute">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Notice({
  tone,
  children,
}: {
  tone: "error" | "ok" | "info";
  children: ReactNode;
}) {
  const styles = {
    error: "border-non text-ink bg-soft",
    ok: "border-veg text-ink bg-soft",
    info: "border-line text-ink bg-soft",
  }[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-[14px] border-l-4 px-4 py-3 ${styles}`}
    >
      {children}
    </div>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[14px] border border-line bg-bg p-4 sm:p-5">
      {children}
    </div>
  );
}
