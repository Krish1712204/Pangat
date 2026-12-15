"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Like the demo: tabs under the header on wide screens,
// a bar at the bottom on phones.
export function DashboardNav({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Screens"
      className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-bg md:static md:gap-1 md:border-t-0 md:border-b md:px-5 md:pt-2.5 print:hidden"
    >
      {links.map((link) => {
        const current = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? "page" : undefined}
            className={`flex min-h-[52px] flex-1 items-center justify-center border-t-4 px-1 text-sm whitespace-nowrap md:min-h-11 md:flex-none md:border-t-0 md:border-b-4 md:px-2.5 md:text-base ${
              current ? "border-pri font-bold" : "border-transparent"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
