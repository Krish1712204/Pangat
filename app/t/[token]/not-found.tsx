export default function WrongQr() {
  return (
    <main className="mx-auto w-full max-w-md px-4 pt-6 pb-8">
      <h1 className="text-[26px]">This QR code is not valid</h1>
      <div className="mt-4 rounded-2xl bg-soft p-5">
        <p>It may be old or damaged. Please ask our staff for help, and they will take your order.</p>
      </div>
    </main>
  );
}
