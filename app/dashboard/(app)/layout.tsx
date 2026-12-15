import { signOut } from "@/app/(auth)/actions";
import { requireStaff } from "@/lib/auth/session";
import { ROLE_LABEL, screensFor } from "@/lib/roles";

import { DashboardNav } from "./nav";

// Links depend on the role, but hiding a link is NOT the protection:
// every page and server action also calls requireStaff() on the server.
export default async function AppLayout({ children }: LayoutProps<"/dashboard">) {
  const ctx = await requireStaff();
  const links = screensFor(ctx.role).map(({ href, label }) => ({ href, label }));

  return (
    <div className="flex flex-1 flex-col pb-[60px] md:pb-0">
      <header className="flex min-h-[60px] items-center gap-3 bg-haldi px-4 py-2 text-[#2b0c18] sm:px-5">
        <span className="font-display text-[26px] font-bold leading-none">Pangat</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold leading-tight">{ctx.restaurantName}</p>
          <p className="truncate text-sm leading-tight">{ROLE_LABEL[ctx.role]}</p>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            className="min-h-11 shrink-0 rounded-[10px] border border-[#2b0c18] px-3 font-medium"
          >
            Sign out
          </button>
        </form>
      </header>
      <DashboardNav links={links} />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 sm:px-5">{children}</main>
    </div>
  );
}
