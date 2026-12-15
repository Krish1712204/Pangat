import Link from "next/link";
import { APP_NAME } from "@/lib/brand";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col bg-room text-white">
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-8 px-5 py-12">
        <div>
          <h1 className="text-[56px] text-haldi sm:text-[72px]">{APP_NAME}</h1>
          <p className="mt-3 text-xl font-medium">QR table ordering for restaurants.</p>
          <p className="mt-2 text-lg text-[#f3d6df]">
            Guests scan the QR on their table, order from their phone and pay.
            Your staff check each order with a 4-digit code, and the kitchen gets the ticket.
          </p>
        </div>
        <div className="grid gap-4 sm:flex sm:items-center">
          <Link
            href="/sign-in"
            className="inline-flex min-h-12 items-center justify-center rounded-[10px] bg-haldi px-8 text-lg font-bold text-[#2b0c18]"
          >
            Sign in
          </Link>
          <p className="text-center text-[#f3d6df] sm:text-left">
            New restaurant?{" "}
            <Link href="/sign-up" className="font-bold text-white underline underline-offset-4">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
