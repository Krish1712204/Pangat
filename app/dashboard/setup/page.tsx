import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { signOut } from "@/app/(auth)/actions";
import { hasRestaurant, requireUser } from "@/lib/auth/session";

import { SetupForm } from "./setup-form";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: "Your restaurant" };

export default async function SetupPage() {
  const user = await requireUser();
  if (await hasRestaurant(user.id)) redirect("/dashboard");

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex min-h-[60px] items-center justify-between gap-3 bg-haldi px-5 py-2 text-[#2b0c18]">
        <span className="font-display text-[26px] font-bold leading-none">{APP_NAME}</span>
        <form action={signOut}>
          <button
            type="submit"
            className="min-h-11 rounded-[10px] border border-[#2b0c18] px-3 font-medium"
          >
            Sign out
          </button>
        </form>
      </header>
      <main className="flex flex-1 justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl">Add your restaurant</h1>
          <p className="mt-1 text-mute">
            You will be its owner. You can add your staff after this.
          </p>
          <div className="mt-6">
            <SetupForm />
          </div>
        </div>
      </main>
    </div>
  );
}
