import Link from "next/link";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex min-h-[60px] items-center bg-haldi px-5 py-2 text-[#2b0c18]">
        <Link href="/" className="font-display text-[26px] font-bold leading-none">
          Pangat
        </Link>
      </header>
      <main className="flex flex-1 justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
