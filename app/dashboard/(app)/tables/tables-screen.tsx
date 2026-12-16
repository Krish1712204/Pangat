"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";

import { QrSvg } from "@/components/qr-svg";
import { Notice, inputClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import type { ActionResult } from "@/lib/menu-types";
import type { TablesData, TableView } from "@/lib/tables";
import { MAX_TABLE_NAME } from "@/lib/table-names";

import { addTables, deleteTable, makeNewQr, renameTable } from "./actions";

const OFFLINE: ActionResult = { ok: false, error: "Could not reach the server. Check your internet and try again." };

async function call(action: () => Promise<ActionResult>) {
  try {
    return await action();
  } catch {
    return OFFLINE;
  }
}

// Haldi buttons on the kokum cards, like the demo.
const cardButton =
  "inline-flex min-h-11 w-full items-center justify-center rounded-[10px] border border-haldi bg-haldi px-3 text-sm font-bold text-[#2b0c18] disabled:cursor-not-allowed disabled:opacity-50";
const cardGhostButton =
  "inline-flex min-h-11 w-full items-center justify-center rounded-[10px] border border-[#f3d6df] px-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50";

export function TablesScreen({ data }: { data: TablesData }) {
  const [banner, setBanner] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const report = (result: ActionResult) =>
    setBanner(result.ok ? (result.notice ? { tone: "ok", text: result.notice } : null) : { tone: "error", text: result.error });

  const ids = new Set(data.tables.map((t) => t.id));
  const chosen = [...selected].filter((id) => ids.has(id));
  const empty = data.tables.length === 0;

  return (
    <>
      <p className="mt-1 text-mute">
        One code for each table, so the system knows where every order comes from.
      </p>

      {data.siteError ? (
        <div className="mt-4">
          <Notice tone="error">{data.siteError}</Notice>
        </div>
      ) : null}
      {data.siteWarning ? (
        <div role="alert" className="mt-4 rounded-2xl bg-haldi px-4 py-3 text-[#2b0c18]">
          <p className="font-bold">Test codes only</p>
          <p>{data.siteWarning}</p>
        </div>
      ) : null}

      {banner ? (
        <div className="sticky top-2 z-[5] mt-4 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Notice tone={banner.tone}>{banner.text}</Notice>
          </div>
          <button
            type="button"
            className="min-h-11 rounded-[10px] border border-line bg-bg px-3"
            onClick={() => setBanner(null)}
            aria-label="Hide this message"
          >
            ✕
          </button>
        </div>
      ) : null}

      {empty ? (
        <div className="mt-6 rounded-2xl bg-soft p-5">
          <h2 className="text-2xl">Add your first tables</h2>
          <p className="mt-1 text-mute">
            Each table gets its own QR code. Print the cards and put one on each table. Guests scan it to order.
          </p>
          <AddTablesForm suggestion="Table 1 to 10" onResult={report} />
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-[14px] bg-soft p-4">
            <AddTablesForm onResult={report} />
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-2xl">
              {data.tables.length === 1 ? "1 table" : `${data.tables.length} tables`}
            </h2>
            {!data.siteError ? (
              <>
                <Link href="/dashboard/tables/print" className={primaryButtonClass}>
                  Print all
                </Link>
                {chosen.length ? (
                  <Link href={`/dashboard/tables/print?t=${chosen.join(",")}`} className={secondaryButtonClass}>
                    Print selected ({chosen.length})
                  </Link>
                ) : (
                  <span className={`${secondaryButtonClass} opacity-50`} aria-disabled="true">
                    Print selected (0)
                  </span>
                )}
              </>
            ) : null}
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => setSelected(chosen.length === data.tables.length ? new Set() : new Set(ids))}
            >
              {chosen.length === data.tables.length ? "Clear choice" : "Choose all"}
            </button>
          </div>

          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">
            {data.tables.map((table) => (
              <TableCard
                key={table.id}
                table={table}
                checked={selected.has(table.id)}
                onCheck={(on) =>
                  setSelected((current) => {
                    const next = new Set(current);
                    if (on) next.add(table.id);
                    else next.delete(table.id);
                    return next;
                  })
                }
                onResult={report}
              />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function AddTablesForm({ suggestion, onResult }: { suggestion?: string; onResult: (result: ActionResult) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      ref={formRef}
      className="mt-3 grid gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        const names = String(new FormData(event.currentTarget).get("names") ?? "");
        startTransition(async () => {
          const result = await call(() => addTables(names));
          setError(result.ok ? null : result.error);
          if (result.ok) {
            formRef.current?.reset();
            onResult(result);
          }
        });
      }}
    >
      <label htmlFor="table-names" className="font-medium">
        Add tables
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="table-names"
          name="names"
          required
          defaultValue={suggestion}
          placeholder="Table 11 to 15"
          autoComplete="off"
          aria-describedby={`table-names-hint${error ? " table-names-error" : ""}`}
          aria-invalid={error ? true : undefined}
          className={`${inputClass} min-w-0 flex-1 basis-56`}
        />
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      <p id="table-names-hint" className="text-sm text-mute">
        One name, a range like Table 1 to 10, or names with commas: Bar 1, Bar 2, Terrace.
      </p>
      {error ? (
        <p id="table-names-error" role="alert" className="text-sm text-non">
          {error}
        </p>
      ) : null}
    </form>
  );
}

type Mode = "idle" | "rename" | "qr" | "delete";

function TableCard({
  table,
  checked,
  onCheck,
  onResult,
}: {
  table: TableView;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onResult: (result: ActionResult) => void;
}) {
  const [mode, setMode] = useState<Mode>("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const act = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const result = await call(action);
      if (result.ok) {
        setMode("idle");
        setError(null);
        onResult(result);
      } else {
        setError(result.error);
      }
    });

  const open = (next: Mode) => {
    setError(null);
    setMode(next);
  };

  return (
    <li className="grid content-start justify-items-center gap-2 rounded-[18px] bg-room p-3 text-center text-white">
      {table.qr ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 self-start justify-self-start text-sm">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onCheck(e.target.checked)}
            className="size-5 accent-[#f4b62c]"
          />
          Print
          <span className="sr-only"> {table.label}</span>
        </label>
      ) : null}

      <h3 className="text-2xl break-words text-haldi">{table.label}</h3>
      {table.busy ? (
        <span className="rounded-full bg-haldi px-2 text-xs font-bold text-[#2b0c18]">Guests now</span>
      ) : null}

      {table.qr ? (
        <div className="w-full max-w-[150px] rounded-[10px] bg-white p-1.5">
          <QrSvg qr={table.qr} label={`QR code for ${table.label}`} className="w-full" />
        </div>
      ) : (
        <p className="text-sm text-[#f3d6df]">No QR code yet. The site address (SITE_URL) is not set up.</p>
      )}
      {table.link ? <p className="text-xs break-all text-[#f3d6df]">{table.link}</p> : null}

      {mode === "rename" ? (
        <form
          className="grid w-full gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const name = String(new FormData(event.currentTarget).get("name") ?? "");
            act(() => renameTable(table.id, name));
          }}
        >
          <input
            name="name"
            defaultValue={table.label}
            maxLength={MAX_TABLE_NAME}
            required
            autoFocus
            aria-label={`New name for ${table.label}`}
            className={`${inputClass} text-ink`}
          />
          <button type="submit" disabled={pending} className={cardButton}>
            {pending ? "Saving…" : "Save name"}
          </button>
          <button type="button" disabled={pending} className={cardGhostButton} onClick={() => open("idle")}>
            Cancel
          </button>
        </form>
      ) : mode === "qr" ? (
        <div className="grid w-full gap-2 rounded-[10px] bg-[#2b0c18] p-2 text-left text-sm">
          <p>
            <b>Make a new QR for {table.label}?</b> The old printed card will stop working. You will need to print a new card.
          </p>
          <button type="button" disabled={pending} className={cardButton} onClick={() => act(() => makeNewQr(table.id))}>
            {pending ? "Making…" : "Yes, make a new QR"}
          </button>
          <button type="button" disabled={pending} className={cardGhostButton} onClick={() => open("idle")}>
            Cancel
          </button>
        </div>
      ) : mode === "delete" ? (
        <div className="grid w-full gap-2 rounded-[10px] bg-[#2b0c18] p-2 text-left text-sm">
          <p>
            <b>Delete {table.label}?</b> Its QR card will stop working.
          </p>
          <button
            type="button"
            disabled={pending}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-[10px] border border-white bg-white px-3 font-bold text-[#b3261e] disabled:opacity-50"
            onClick={() => act(() => deleteTable(table.id))}
          >
            {pending ? "Deleting…" : "Yes, delete"}
          </button>
          <button type="button" disabled={pending} className={cardGhostButton} onClick={() => open("idle")}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="grid w-full gap-2">
          <button type="button" className={cardButton} onClick={() => open("rename")} aria-label={`Rename ${table.label}`}>
            Rename
          </button>
          <button
            type="button"
            className={cardGhostButton}
            onClick={() => open("qr")}
            aria-label={`Make a new QR for ${table.label}`}
          >
            Make a new QR
          </button>
          <button type="button" className={cardGhostButton} onClick={() => open("delete")} aria-label={`Delete ${table.label}`}>
            Delete
          </button>
        </div>
      )}

      {error ? (
        <p role="alert" className="w-full rounded-[10px] bg-white px-2 py-1.5 text-left text-sm text-[#b3261e]">
          {error}
        </p>
      ) : null}
    </li>
  );
}
