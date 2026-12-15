import { Suspense } from "react";

import { signOut } from "@/app/(auth)/actions";
import { requireStaff } from "@/lib/auth/session";
import { ROLE_LABEL, screensFor } from "@/lib/roles";

import { DashboardNav } from "./nav";

// The frame (header, page area) shows at once. Only the parts that need the
// signed-in person (restaurant name, role, Sign out, links) wait, each in its
// own <Suspense>, so moving between screens is instant. Pages have their own
// loading state from loading.tsx.
//
// Links depend on the role, but hiding a link is NOT the protection:
// every page and server action also calls requireStaff() on the server.
export default function AppLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex flex-1 flex-col pb-[60px] md:pb-0 print:pb-0">
      <header className="flex min-h-[60px] items-center gap-3 bg-haldi px-4 py-2 text-[#2b0c18] sm:px-5 print:hidden">
        <span className="font-display text-[26px] font-bold leading-none">Pangat</span>
        <Suspense fallback={<WhoSkeleton />}>
          <Who />
        </Suspense>
      </header>
      <Suspense fallback={<NavSkeleton />}>
        <Nav />
      </Suspense>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 sm:px-5 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}

async function Who() {
  const ctx = await requireStaff();
  return (
    <>
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold leading-tight">{ctx.restaurantName}</p>
        <p className="truncate text-sm leading-tight">{ROLE_LABEL[ctx.role]}</p>
      </div>
      <form action={signOut}>
        <button type="submit" className="min-h-11 shrink-0 rounded-[10px] border border-[#2b0c18] px-3 font-medium">
          Sign out
        </button>
      </form>
    </>
  );
}

async function Nav() {
  const ctx = await requireStaff();
  const links = screensFor(ctx.role).map(({ href, label }) => ({ href, label }));
  return <DashboardNav links={links} />;
}

function WhoSkeleton() {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3" aria-hidden="true">
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="h-4 w-36 max-w-full animate-pulse rounded bg-[#2b0c18]/15" />
        <div className="h-3 w-16 animate-pulse rounded bg-[#2b0c18]/15" />
      </div>
      <div className="h-11 w-[84px] shrink-0 rounded-[10px] border border-[#2b0c18]/30" />
    </div>
  );
}

function NavSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-x-0 bottom-0 z-10 h-[56px] border-t border-line bg-bg md:static md:h-[55px] md:border-t-0 md:border-b print:hidden"
    />
  );
}
