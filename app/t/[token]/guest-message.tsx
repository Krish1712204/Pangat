"use client";

export function GuestMessage({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-md px-4 pt-6 pb-8">
      <h1 className="text-[26px]">{title}</h1>
      {subtitle ? <p className="text-mute">{subtitle}</p> : null}
      <div className="mt-4 grid gap-3 rounded-2xl bg-soft p-5">{children}</div>
    </main>
  );
}

export function ReloadButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="inline-flex min-h-11 items-center justify-center justify-self-start rounded-[10px] border border-pri bg-pri px-4 font-bold text-onpri"
    >
      Try again
    </button>
  );
}
