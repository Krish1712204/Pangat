import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import {
  checkEnv,
  checkPublishable,
  checkSecret,
  type CheckResult,
  type Status,
} from "./checks";

export const metadata: Metadata = {
  title: "Connection test · Pangat",
  robots: { index: false, follow: false },
};

const BADGE: Record<Status, { label: string; className: string }> = {
  ok: { label: "Working", className: "bg-veg text-bg" },
  fail: { label: "Problem", className: "bg-non text-bg" },
  skip: { label: "Not checked", className: "bg-soft text-mute" },
};

export default async function TestPage() {
  await connection(); // run on every visit, never at build time

  const [env, publishable, secret] = await Promise.all([
    checkEnv(),
    checkPublishable(),
    checkSecret(),
  ]);
  const results = [env, publishable, secret];
  const allOk = results.every((r) => r.status === "ok");
  const nothingSet = results.slice(1).every((r) => r.status === "skip");

  return (
    <main className="flex-1">
      <header className="bg-haldi text-[#2b0c18] px-5 py-3 flex items-center gap-4 min-h-[60px]">
        <h1 className="text-[26px]">Pangat</h1>
        <p className="font-medium flex-1">Database connection test</p>
      </header>

      <div className="mx-auto max-w-xl px-4 py-6">
        <Summary allOk={allOk} nothingSet={nothingSet} />

        <ul className="mt-4 grid gap-3">
          {results.map((r) => (
            <ResultCard key={r.title} result={r} />
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/test"
            prefetch={false}
            className="inline-flex min-h-11 items-center rounded-[10px] bg-pri px-4 font-bold text-onpri"
          >
            Check again
          </Link>
          <p className="text-sm text-mute">
            This page never shows your keys. Delete it before launch.
          </p>
        </div>
      </div>
    </main>
  );
}

function Summary({
  allOk,
  nothingSet,
}: {
  allOk: boolean;
  nothingSet: boolean;
}) {
  if (allOk) {
    return (
      <div className="rounded-2xl bg-soft p-4">
        <h2 className="text-2xl">Connected</h2>
        <p className="text-mute">Supabase is set up correctly.</p>
      </div>
    );
  }
  if (nothingSet) {
    return (
      <div className="rounded-2xl bg-soft p-4">
        <h2 className="text-2xl">Supabase is not set up yet</h2>
        <p className="text-mute">
          Fill in the three settings in <code>.env.local</code>, then restart{" "}
          <code>npm run dev</code> and check again.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl bg-soft p-4">
      <h2 className="text-2xl">Something needs fixing</h2>
      <p className="text-mute">Read the problem below, fix it, then check again.</p>
    </div>
  );
}

function ResultCard({ result }: { result: CheckResult }) {
  const badge = BADGE[result.status];
  return (
    <li className="rounded-[14px] border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg">{result.title}</h3>
        <span
          className={`shrink-0 rounded-full px-3 py-0.5 text-sm font-bold ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>
      <p className="mt-1">{result.message}</p>
      {result.code ? (
        <p className="mt-1 text-sm text-mute">Error code: {result.code}</p>
      ) : null}
    </li>
  );
}
