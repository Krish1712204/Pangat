"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { BillView } from "@/components/bill-view";
import { GstinWarning } from "@/components/gstin-warning";
import { Notice, primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import { DISCOUNTS, METHODS, METHOD_LABEL, STATE_LABEL, paymentDifference, waitingFor, type Method, type TableState } from "@/lib/counter-logic";
import type { ActionResult, CounterData, CounterTable, PaymentResult, WaitingOrder } from "@/lib/counter-types";
import { formatIstTime } from "@/lib/india-time";
import { formatRupees } from "@/lib/money";

import { approveOrder, clearTable, rejectOrder, setDiscount, takePayment, waiterSent } from "./actions";
import { Chime } from "./sound";
import { useLive } from "./use-live";

const OFFLINE = "Could not reach the server. Check your internet and try again.";

const TILE: Record<TableState, string> = {
  free: "bg-soft text-ink",
  check_code: "bg-haldi text-[#2b0c18]",
  food_coming: "bg-room text-white",
  eating: "bg-room text-white ring-4 ring-inset ring-haldi",
  wants_to_pay: "bg-soft text-ink border-2 border-dashed border-pri",
  paid: "bg-soft text-ink border-2 border-veg",
};

type Banner = { tone: "ok" | "error"; text: string } | null;
type Paid = { sessionId: string; invoiceNo: string; billId: string; confirmed: number; saved: number };

export function CounterScreen({ initial }: { initial: CounterData }) {
  const [data, setData] = useState(initial);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [paid, setPaid] = useState<Paid | null>(null);
  const [pending, startTransition] = useTransition();
  const chime = useRef<Chime | null>(null);
  const seen = useRef(new Set(initial.waiting.map((o) => o.id)));
  const baseTitle = useRef<string | null>(null);

  const selected = data.tables.find((t) => t.id === selectedId) ?? null;

  async function reload(sessionOverride?: string | null): Promise<boolean> {
    const session = sessionOverride === undefined ? (selected?.sessionId ?? null) : sessionOverride;
    try {
      const response = await fetch(`/dashboard/counter/data${session ? `?session=${session}` : ""}`, { cache: "no-store" });
      if (!response.ok) {
        setLoadFailed(true);
        return false;
      }
      const fresh = (await response.json()) as CounterData;
      const newOrder = fresh.waiting.some((o) => !seen.current.has(o.id));
      for (const o of fresh.waiting) seen.current.add(o.id);
      chime.current?.update(fresh.waiting.length, newOrder);
      setData(fresh);
      setLoadFailed(false);
      return true;
    } catch {
      setLoadFailed(true);
      return false;
    }
  }

  const live = useLive(data.restaurantId, () => reload());

  // The waiting time ticks on, and the tab title shows waiting orders, so a
  // hidden counter tab still says "(2) New order" in the browser's tab bar.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);
  useEffect(() => {
    baseTitle.current ??= document.title;
    const count = data.waiting.length;
    document.title = count ? `(${count}) New order · ${baseTitle.current}` : baseTitle.current;
  }, [data.waiting.length]);
  useEffect(() => () => chime.current?.disable(), []);

  function act(action: () => Promise<ActionResult>, after?: (r: ActionResult) => void) {
    startTransition(async () => {
      let result: ActionResult;
      try {
        result = await action();
      } catch {
        result = { ok: false, error: OFFLINE };
      }
      setBanner(result.ok ? (result.notice ? { tone: "ok", text: result.notice } : null) : { tone: "error", text: result.error });
      after?.(result);
      await reload();
    });
  }

  function select(table: CounterTable) {
    setSelectedId(table.id);
    setPaid(null);
    if (table.sessionId) startTransition(async () => void (await reload(table.sessionId)));
  }

  async function toggleSound() {
    if (soundOn) {
      chime.current?.disable();
      chime.current = null;
      setSoundOn(false);
      return;
    }
    chime.current ??= new Chime();
    const ok = await chime.current.enable();
    setSoundOn(ok);
    if (ok) {
      chime.current.update(data.waiting.length, false);
      // Keep a tablet's screen on while the counter is open, if allowed.
      try {
        await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<unknown> } }).wakeLock?.request("screen");
      } catch {
        // Not allowed here: fine.
      }
    } else {
      setBanner({ tone: "error", text: "This browser did not allow sound. Check that the tab is not muted." });
    }
  }

  const calls = data.tables.filter((t) => t.waiterCalled && t.sessionId);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl">Counter</h1>
        <span className="flex items-center gap-2 text-sm text-mute" role="status">
          <span
            aria-hidden="true"
            className={`size-2.5 rounded-full ${live === "live" && !loadFailed ? "bg-veg" : live === "connecting" ? "bg-line" : "bg-non"}`}
          />
          {live === "live" && !loadFailed ? "Live" : live === "connecting" ? "Connecting…" : "Not live"}
        </span>
        <button type="button" className={soundOn ? secondaryButtonClass : primaryButtonClass} onClick={() => void toggleSound()} aria-pressed={soundOn}>
          {soundOn ? "Sound on" : "Turn on sound"}
        </button>
      </div>

      {live === "down" || loadFailed ? (
        <div role="alert" className="mt-3 rounded-2xl bg-non px-4 py-3 text-white">
          <p className="font-bold">Live updates are not working.</p>
          <p>This screen checks for changes every 30 seconds. Check the internet. New orders may show late.</p>
        </div>
      ) : null}
      <GstinWarning rate={data.gstRate} gstin={data.gstin} isOwner={data.isOwner} />
      {banner ? (
        <div className="sticky top-2 z-[5] mt-3 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Notice tone={banner.tone}>{banner.text}</Notice>
          </div>
          <button type="button" className="min-h-11 rounded-[10px] border border-line bg-bg px-3" onClick={() => setBanner(null)} aria-label="Hide this message">
            ✕
          </button>
        </div>
      ) : null}

      {data.sales ? (
        <div className="mt-4 flex flex-wrap gap-x-9 gap-y-1.5">
          <div>
            <div className="font-display text-[32px] font-bold tabular-nums">{formatRupees(data.sales.totalPaise)}</div>
            <span className="text-mute">Sales today</span>
          </div>
          <div>
            <div className="font-display text-[32px] font-bold tabular-nums">{data.sales.count}</div>
            <span className="text-mute">Bills paid</span>
          </div>
          <div>
            <div className="font-display text-[32px] font-bold tabular-nums">
              {data.sales.count ? formatRupees(Math.round(data.sales.totalPaise / data.sales.count / 100) * 100) : "–"}
            </div>
            <span className="text-mute">Average bill</span>
          </div>
        </div>
      ) : null}

      <section aria-label="Waiting orders" className="mt-4 grid gap-3 empty:hidden">
        {data.waiting.map((order) => (
          <WaitingCard key={order.id} order={order} now={now} disabled={pending} act={act} />
        ))}
      </section>

      {calls.length ? (
        <section aria-label="Waiter calls" className="mt-3 grid gap-2">
          {calls.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-pri px-4 py-2">
              <span className="flex-1 font-bold">{t.label} is calling a waiter</span>
              <button type="button" className={secondaryButtonClass} disabled={pending} onClick={() => act(() => waiterSent(t.sessionId))}>
                Waiter sent
              </button>
            </div>
          ))}
        </section>
      ) : null}

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
        <section aria-label="Tables">
          {data.tables.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-2.5">
              {data.tables.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={selectedId === t.id}
                  onClick={() => select(t)}
                  className={`flex min-h-[104px] flex-col justify-between rounded-2xl p-3 text-left leading-tight aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-pri ${TILE[t.state]}`}
                >
                  <span className="font-display text-[26px] font-bold break-words">{t.label}</span>
                  <span className="text-sm">
                    {t.waiterCalled ? (
                      <b className="block">Calling waiter</b>
                    ) : null}
                    {STATE_LABEL[t.state]}
                    {t.foodPaise ? <span className="block tabular-nums">Food {formatRupees(t.foodPaise)} before GST</span> : null}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-soft p-5">
              <p className="font-bold">No tables yet.</p>
              <p className="text-mute">{data.isOwner ? "Add your tables on the Tables screen." : "The owner adds tables on the Tables screen."}</p>
            </div>
          )}
        </section>

        <aside
          aria-label={selected ? `${selected.label} bill` : "Table bill"}
          className={`${selected ? "fixed inset-0 z-20 overflow-y-auto bg-bg p-4 pb-24" : "hidden"} md:static md:z-auto md:block md:overflow-visible md:p-0 md:pb-0`}
        >
          {selected ? (
            <TablePanel
              key={selected.id}
              table={selected}
              data={data}
              paid={paid?.sessionId === selected.sessionId ? paid : null}
              disabled={pending}
              act={act}
              onBack={() => setSelectedId(null)}
              onPaid={setPaid}
              onChanged={(text) => {
                if (text) setBanner({ tone: "error", text });
                void reload();
              }}
            />
          ) : (
            <div className="rounded-2xl border border-line p-4 text-mute">Choose a table to see its bill.</div>
          )}
        </aside>
      </div>

      <section className="mt-8" aria-labelledby="today-bills">
        <h2 id="today-bills" className="text-2xl">
          Today&apos;s bills
        </h2>
        {data.todayBills.length ? (
          <ul className="mt-2 divide-y divide-line rounded-[14px] border border-line">
            {data.todayBills.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                <span className="w-20 text-mute tabular-nums">{formatIstTime(new Date(b.createdAt))}</span>
                <span className="min-w-0 flex-1 basis-40">
                  <b>{b.invoiceNo}</b>, {b.tableLabel}, {METHOD_LABEL[b.method] ?? b.method}
                </span>
                <span className="font-bold tabular-nums">{formatRupees(b.totalPaise)}</span>
                <Link href={`/dashboard/counter/bills/${b.id}/print`} target="_blank" className={secondaryButtonClass}>
                  Print
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-mute">No bills paid yet today.</p>
        )}
      </section>
    </>
  );
}

function WaitingCard({
  order,
  now,
  disabled,
  act,
}: {
  order: WaitingOrder;
  now: number | null;
  disabled: boolean;
  act: (action: () => Promise<ActionResult>) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-haldi px-4 py-3.5 text-[#2b0c18]">
      <div>
        <span className="text-sm">{order.tableLabel}, code</span>
        <div className="font-display text-[40px] leading-none font-bold tracking-[0.05em]">{order.code}</div>
      </div>
      <div className="min-w-0 flex-[1_1_200px]">
        <b>Order {order.no}</b>
        {now ? <span>, {waitingFor(order.createdAt, now)}</span> : null}
        <ul className="mt-0.5">
          {order.lines.map((l, i) => (
            <li key={i}>
              {l.qty} × {l.name}
              {l.options ? <span className="text-sm">, {l.options}</span> : null}
            </li>
          ))}
        </ul>
        {order.note ? <p className="mt-1 font-bold">Note: {order.note}</p> : null}
      </div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold">Reject order {order.no} from {order.tableLabel}?</span>
          <button
            type="button"
            disabled={disabled}
            className="min-h-11 rounded-[10px] border border-[#2b0c18] bg-[#2b0c18] px-4 font-bold text-white disabled:opacity-50"
            onClick={() => act(() => rejectOrder(order.id))}
          >
            Yes, reject
          </button>
          <button type="button" className="min-h-11 rounded-[10px] border border-[#2b0c18] px-4" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={disabled} className="min-h-11 rounded-[10px] border border-[#2b0c18] px-4 disabled:opacity-50" onClick={() => setConfirming(true)}>
            Reject
          </button>
          <button
            type="button"
            disabled={disabled}
            className="min-h-11 rounded-[10px] border border-[#2b0c18] bg-[#2b0c18] px-4 font-bold text-white disabled:opacity-50"
            onClick={() => act(() => approveOrder(order.id))}
          >
            Code matches, approve
          </button>
        </div>
      )}
    </div>
  );
}

function TablePanel({
  table,
  data,
  paid,
  disabled,
  act,
  onBack,
  onPaid,
  onChanged,
}: {
  table: CounterTable;
  data: CounterData;
  paid: Paid | null;
  disabled: boolean;
  act: (action: () => Promise<ActionResult>) => void;
  onBack: () => void;
  onPaid: (p: Paid) => void;
  /** Load fresh data; with a message, also show it as an error. */
  onChanged: (message: string) => void;
}) {
  const bill = data.selected && data.selected.sessionId === table.sessionId ? data.selected : null;
  const [method, setMethod] = useState<Method | null>(null);
  const [paying, startPaying] = useTransition();

  function pay(chosen: Method, confirmed: number) {
    startPaying(async () => {
      let result: PaymentResult;
      try {
        result = await takePayment(table.sessionId, chosen, confirmed);
      } catch {
        result = { ok: false, error: `${OFFLINE} Check Today's bills before taking the money again.` };
      }
      setMethod(null);
      if (result.ok) {
        onPaid({ sessionId: table.sessionId!, invoiceNo: result.invoiceNo, billId: result.billId, confirmed: result.confirmedPaise, saved: result.savedPaise });
        onChanged(""); // load the paid bill
      } else {
        onChanged(result.error);
      }
    });
  }

  const difference = paid ? paymentDifference(paid.confirmed, paid.saved) : null;

  return (
    <div className="grid gap-3">
      <button type="button" className={`${secondaryButtonClass} justify-self-start md:hidden`} onClick={onBack}>
        Back to tables
      </button>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-2xl">{table.label}</h2>
        {table.waiterCalled && table.sessionId ? (
          <button type="button" className={secondaryButtonClass} disabled={disabled} onClick={() => act(() => waiterSent(table.sessionId))}>
            Waiter sent
          </button>
        ) : null}
        <a href={`/t/${table.token}`} target="_blank" rel="noopener" className={secondaryButtonClass}>
          Order for guest
        </a>
      </div>

      {!table.sessionId ? (
        <p className="text-mute">No one is seated here. The bill starts when the first order is approved.</p>
      ) : !bill ? (
        <p className="text-mute" role="status">
          Loading the bill…
        </p>
      ) : bill.lines.length === 0 ? (
        <p className="text-mute">Approve the waiting order to start this bill.</p>
      ) : (
        <>
          <p className="text-mute">
            {data.restaurantName}
            {bill.paid ? `, invoice ${bill.paid.invoiceNo}` : ", running bill"}
          </p>
          <BillView bill={bill} />

          {bill.paid ? (
            <>
              <p className="font-bold">Paid by {METHOD_LABEL[bill.paid.method] ?? bill.paid.method}. Invoice {bill.paid.invoiceNo}.</p>
              {difference && difference.kind !== "same" ? (
                <div role="alert" className="rounded-2xl bg-haldi px-4 py-3 text-[#2b0c18]">
                  <p className="font-bold">
                    {difference.kind === "collect"
                      ? `Collect ${formatRupees(difference.amount)} more from the guest.`
                      : `Return ${formatRupees(difference.amount)} to the guest.`}
                  </p>
                  <p>
                    You confirmed {formatRupees(paid!.confirmed)}, but the saved bill is {formatRupees(paid!.saved)}. The bill changed at the last
                    moment.
                  </p>
                </div>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-2">
                <Link href={`/dashboard/counter/bills/${bill.paid.billId}/print`} target="_blank" className={secondaryButtonClass}>
                  Print bill
                </Link>
                <button type="button" className={primaryButtonClass} disabled={disabled} onClick={() => act(() => clearTable(table.sessionId))}>
                  Clear table
                </button>
              </div>
            </>
          ) : (
            <>
              <label className="flex flex-wrap items-center gap-3">
                <span className="flex-1 text-mute">Discount</span>
                <select
                  value={String(bill.discountPercent)}
                  disabled={disabled}
                  onChange={(e) => act(() => setDiscount(table.sessionId, Number(e.target.value)))}
                  className="min-h-11 w-[110px] rounded-[10px] border border-line bg-bg px-3"
                >
                  {(DISCOUNTS as readonly number[]).includes(bill.discountPercent) ? null : (
                    <option value={String(bill.discountPercent)}>{bill.discountPercent}%</option>
                  )}
                  {DISCOUNTS.map((d) => (
                    <option key={d} value={String(d)}>
                      {d ? `${d}%` : "None"}
                    </option>
                  ))}
                </select>
              </label>
              {table.hasWaiting ? <p className="text-mute">Check the waiting order before taking payment.</p> : null}
              <p className="text-mute">Take payment</p>
              <div className="grid grid-cols-3 gap-2">
                {METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={secondaryButtonClass}
                    disabled={disabled || paying || table.hasWaiting || bill.totalPaise <= 0}
                    onClick={() => setMethod(m)}
                  >
                    {METHOD_LABEL[m]}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {method && bill && !bill.paid ? (
        <PayDialog
          tableLabel={table.label}
          method={method}
          totalPaise={bill.totalPaise}
          busy={paying}
          onCancel={() => setMethod(null)}
          onConfirm={() => pay(method, bill.totalPaise)}
        />
      ) : null}
    </div>
  );
}

function PayDialog({
  tableLabel,
  method,
  totalPaise,
  busy,
  onCancel,
  onConfirm,
}: {
  tableLabel: string;
  method: Method;
  totalPaise: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="pay-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[min(92vw,420px)] rounded-2xl bg-bg p-5 text-ink backdrop:bg-black/50"
    >
      <h2 id="pay-title" className="text-2xl">
        Take {formatRupees(totalPaise)} by {METHOD_LABEL[method]}?
      </h2>
      <p className="mt-1 text-mute">
        {tableLabel}. Confirm only after the money is received. We check the bill once more before saving.
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <button type="button" className={secondaryButtonClass} disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className={primaryButtonClass} disabled={busy} onClick={onConfirm}>
          {busy ? "Saving…" : `Yes, ${formatRupees(totalPaise)} received`}
        </button>
      </div>
    </dialog>
  );
}
