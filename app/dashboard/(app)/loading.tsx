export default function ScreenLoading() {
  return (
    <div aria-busy="true">
      <p role="status" className="text-mute">
        Loading…
      </p>
      <div className="mt-4 grid gap-3" aria-hidden="true">
        <div className="h-8 w-40 animate-pulse rounded bg-soft" />
        <div className="h-24 animate-pulse rounded-[14px] bg-soft" />
      </div>
    </div>
  );
}
