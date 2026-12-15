export default function Loading() {
  return (
    <main className="flex-1" aria-busy="true">
      <header className="bg-haldi text-[#2b0c18] px-5 py-3 flex items-center gap-4 min-h-[60px]">
        <h1 className="text-[26px]">Pangat</h1>
        <p className="font-medium flex-1">Database connection test</p>
      </header>
      <div className="mx-auto max-w-xl px-4 py-6">
        <p role="status" className="text-mute">
          Checking the database connection…
        </p>
        <ul className="mt-4 grid gap-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <li
              key={i}
              className="h-[88px] animate-pulse rounded-[14px] border border-line bg-soft"
            />
          ))}
        </ul>
      </div>
    </main>
  );
}
