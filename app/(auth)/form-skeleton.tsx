export function FormSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="grid gap-4" aria-busy="true">
      <p role="status" className="sr-only">
        Loading…
      </p>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid gap-1" aria-hidden="true">
          <div className="h-5 w-24 rounded bg-soft" />
          <div className="h-11 animate-pulse rounded-[10px] bg-soft" />
        </div>
      ))}
      <div className="h-11 animate-pulse rounded-[10px] bg-soft" aria-hidden="true" />
    </div>
  );
}
