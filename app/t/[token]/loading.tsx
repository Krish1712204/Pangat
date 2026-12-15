export default function GuestLoading() {
  return (
    <main aria-busy="true" className="mx-auto w-full max-w-md px-4 pt-4">
      <p role="status" className="sr-only">
        Loading the menu…
      </p>
      <div aria-hidden="true" className="grid gap-3">
        <div className="h-8 w-48 animate-pulse rounded bg-soft" />
        <div className="h-4 w-20 animate-pulse rounded bg-soft" />
        <div className="h-11 animate-pulse rounded-[10px] bg-soft" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="grid grid-cols-[88px_1fr] gap-3 py-2">
            <div className="size-[88px] animate-pulse rounded-[14px] bg-soft" />
            <div className="grid content-start gap-2">
              <div className="h-5 w-3/4 animate-pulse rounded bg-soft" />
              <div className="h-4 w-full animate-pulse rounded bg-soft" />
              <div className="h-4 w-16 animate-pulse rounded bg-soft" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
