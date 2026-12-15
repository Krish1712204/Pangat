export function ComingSoon({ title, about }: { title: string; about: string }) {
  return (
    <>
      <h1 className="text-3xl">{title}</h1>
      <div className="mt-4 rounded-2xl bg-soft p-5">
        <p className="font-display text-2xl font-bold">Coming soon</p>
        <p className="mt-1 text-mute">{about}</p>
      </div>
    </>
  );
}
