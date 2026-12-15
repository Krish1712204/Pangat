export default function DashboardLoading() {
  return (
    <div className="flex flex-1 flex-col" aria-busy="true">
      <div className="min-h-[60px] bg-haldi" />
      <div className="mx-auto w-full max-w-3xl px-4 py-6">
        <p role="status" className="text-mute">
          Loading…
        </p>
        <div className="mt-4 grid gap-3" aria-hidden="true">
          <div className="h-8 w-48 animate-pulse rounded bg-soft" />
          <div className="h-24 animate-pulse rounded-[14px] bg-soft" />
          <div className="h-24 animate-pulse rounded-[14px] bg-soft" />
        </div>
      </div>
    </div>
  );
}
