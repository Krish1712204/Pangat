"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Notice } from "@/components/ui";
import { waitingFor } from "@/lib/counter-logic";
import type { ActionResult } from "@/lib/counter-types";
import {
  ALL_STATIONS,
  LEVEL_WORD,
  SERVE_DELAY_MS,
  columns,
  cookTogether,
  forStation,
  minutesSince,
  movedElsewhere,
  newTicketAlert,
  pickStation,
  timeLevel,
  type KitchenData,
  type Ticket,
  type TicketStatus,
  type TimeLevel,
} from "@/lib/kitchen-logic";
import { useStored } from "@/lib/use-stored";

import { LiveBar, LiveDown } from "../live/live-status";
import { useLive, type LiveTable } from "../live/use-live";
import { useServerClock } from "../live/use-server-clock";
import { useSound } from "../live/use-sound";
import { useTitleCount } from "../live/use-title-count";
import { moveTicket } from "./actions";

// Read from a metre away and tapped with wet hands on a 10 inch tablet:
// big type, one big button per ticket, space between tickets.

const LIVE_TABLES: readonly LiveTable[] = ["kots", "table_sessions"];
const REPEAT_S = 60;
const OFFLINE = "Could not reach the server. Check your internet and try again.";
const ALREADY_MOVED = "This was already moved.";

const COLUMN: Record<TicketStatus, { title: string; action: string }> = {
  new: { title: "New", action: "Start cooking" },
  cooking: { title: "Cooking", action: "Mark ready" },
  ready: { title: "Ready", action: "Mark served" },
};

const readStation = (value: unknown) => (typeof value === "string" ? value : ALL_STATIONS);

type View = "tickets" | "cook";

export function KitchenScreen({ initial }: { initial: KitchenData }) {
  const [data, setData] = useState(initial);
  const [loadFailed, setLoadFailed] = useState(false);
  const [banner, setBanner] = useState<{ text: string } | null>(null);
  const [view, setView] = useState<View>("tickets");
  const [phoneColumn, setPhoneColumn] = useState<TicketStatus>("new");
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** Mark served countdowns: ticket id to the moment (this device's clock) it is sent. */
  const [serving, setServing] = useState<Readonly<Record<string, number>>>({});
  const [tick, setTick] = useState<number | null>(null);

  const [savedStation, setSavedStation] = useStored<string>(`pangat:kitchen-station:${initial.restaurantId}`, readStation, ALL_STATIONS);
  const station = pickStation(savedStation, data.stations);
  // For loads started earlier (a countdown, a slow move): the station chosen NOW.
  const savedStationNow = useRef(savedStation);
  useEffect(() => {
    savedStationNow.current = savedStation;
  }, [savedStation]);

  const seen = useRef(new Set(initial.tickets.map((t) => t.id)));
  // The countdown timers live here, not in a ticket, so a refresh, another
  // station, another column or Cook together never cancels or restarts them.
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const loads = useRef({ started: 0, shown: 0 });
  // Tickets being sent now. A ref, so a double tap is stopped before the screen redraws.
  const sending = useRef(new Set<string>());

  const sound = useSound(REPEAT_S);
  const clock = useServerClock(initial.serverNow);

  async function reload(): Promise<boolean> {
    const mine = ++loads.current.started;
    try {
      const response = await fetch("/dashboard/kitchen/data", { cache: "no-store" });
      if (!response.ok) {
        setLoadFailed(true);
        return false;
      }
      const fresh = (await response.json()) as KitchenData;
      if (mine < loads.current.shown) return true; // a newer load is already on screen
      loads.current.shown = mine;

      const alert = newTicketAlert(fresh.tickets, pickStation(savedStationNow.current, fresh.stations), seen.current);
      for (const t of fresh.tickets) seen.current.add(t.id);
      sound.update(alert.waiting, alert.fresh);
      clock.sync(fresh.serverNow);

      const gone = movedElsewhere(timers.current.keys(), fresh.tickets);
      for (const id of gone) stopCountdown(id);
      if (gone.length) setBanner({ text: ALREADY_MOVED });

      setData(fresh);
      setLoadFailed(false);
      return true;
    } catch {
      setLoadFailed(true);
      return false;
    }
  }

  const live = useLive("kitchen", data.restaurantId, LIVE_TABLES, () => reload());

  const shown = forStation(data.tickets, station);
  const byStatus = columns(shown);
  useTitleCount(byStatus.new.length, "New ticket");

  // Leaving the screen or closing the page stops every countdown: those
  // tickets simply stay in Ready.
  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const timer of running.values()) clearTimeout(timer);
      running.clear();
    };
  }, []);

  // The countdown numbers tick while any countdown runs.
  const counting = Object.keys(serving).length > 0;
  useEffect(() => {
    if (!counting) return;
    const update = () => setTick(Date.now());
    const first = setTimeout(update, 0);
    const every = setInterval(update, 250);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [counting]);

  // A message goes away by itself after a while: wet hands need not close it.
  useEffect(() => {
    if (!banner) return;
    const hide = setTimeout(() => setBanner(null), 10_000);
    return () => clearTimeout(hide);
  }, [banner]);

  function setOne<T>(set: ReadonlySet<T>, item: T, on: boolean): ReadonlySet<T> {
    const next = new Set(set);
    if (on) next.add(item);
    else next.delete(item);
    return next;
  }

  async function send(ticket: Ticket, from: TicketStatus) {
    if (sending.current.has(ticket.id)) return;
    sending.current.add(ticket.id);
    setBusy((b) => setOne(b, ticket.id, true));
    let result: ActionResult;
    try {
      result = await moveTicket(ticket.id, from);
    } catch {
      result = { ok: false, error: OFFLINE };
    }
    sending.current.delete(ticket.id);
    setBusy((b) => setOne(b, ticket.id, false));
    if (!result.ok) setBanner({ text: result.error });
    await reload();
  }

  function stopCountdown(id: string) {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setServing((s) => {
      const next = { ...s };
      delete next[id];
      return next;
    });
  }

  function startCountdown(ticket: Ticket) {
    if (timers.current.has(ticket.id)) return;
    const timer = setTimeout(() => {
      stopCountdown(ticket.id);
      void send(ticket, "ready");
    }, SERVE_DELAY_MS);
    timers.current.set(ticket.id, timer);
    setServing((s) => ({ ...s, [ticket.id]: Date.now() + SERVE_DELAY_MS }));
  }

  function press(ticket: Ticket) {
    if (sending.current.has(ticket.id) || timers.current.has(ticket.id)) return;
    if (ticket.status === "ready") startCountdown(ticket);
    else void send(ticket, ticket.status);
  }

  function chooseStation(id: string) {
    setSavedStation(id);
    // Repeats follow the chosen station; changing it never counts as a new ticket.
    sound.update(newTicketAlert(data.tickets, id, seen.current).waiting, false);
  }

  async function toggleSound() {
    const ok = await sound.toggle(byStatus.new.length);
    if (!ok) setBanner({ text: "This browser did not allow sound. Check that the tab is not muted." });
  }

  const secondsLeft = (id: string) => {
    const at = serving[id];
    if (at === undefined) return null;
    if (tick === null) return SERVE_DELAY_MS / 1000;
    return Math.min(SERVE_DELAY_MS / 1000, Math.max(0, Math.ceil((at - tick) / 1000)));
  };

  const stationName = station === ALL_STATIONS ? "All stations" : (data.stations.find((s) => s.id === station)?.name ?? "All stations");

  return (
    <div className="kitchen-wide">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl">Kitchen</h1>
        <LiveBar live={live} loadFailed={loadFailed} soundOn={sound.on} onSound={() => void toggleSound()} large />
      </div>

      <LiveDown live={live} loadFailed={loadFailed} what="New tickets" />
      {banner ? (
        <div className="sticky top-2 z-[5] mt-3 flex items-start gap-2">
          <div className="min-w-0 flex-1 text-lg font-bold">
            <Notice tone="error">{banner.text}</Notice>
          </div>
          <button type="button" className="min-h-14 min-w-14 rounded-[10px] border border-line bg-bg px-3 text-lg" onClick={() => setBanner(null)} aria-label="Hide this message">
            ✕
          </button>
        </div>
      ) : null}

      <div role="group" aria-label="Station" className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 py-1">
        {[{ id: ALL_STATIONS, name: "All stations" }, ...data.stations].map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={station === s.id}
            onClick={() => chooseStation(s.id)}
            className="min-h-14 flex-none rounded-full border border-line bg-bg px-5 text-lg font-medium whitespace-nowrap aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:font-bold aria-pressed:text-bg"
          >
            {s.name}
          </button>
        ))}
      </div>

      <div role="group" aria-label="View" className="mt-3 inline-flex rounded-xl border border-line p-1">
        {(
          [
            ["tickets", "Tickets"],
            ["cook", "Cook together"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className="min-h-14 rounded-lg px-5 text-lg font-medium aria-pressed:bg-pri aria-pressed:font-bold aria-pressed:text-onpri"
          >
            {label}
          </button>
        ))}
      </div>

      {view === "cook" ? (
        <CookTogether tickets={shown} stationName={stationName} />
      ) : (
        <>
          {/* Phones: one column at a time. */}
          <div role="group" aria-label="Column" className="mt-4 grid grid-cols-3 gap-2 md:hidden">
            {(Object.keys(COLUMN) as TicketStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={phoneColumn === s}
                onClick={() => setPhoneColumn(s)}
                className="min-h-14 rounded-xl border border-line bg-bg px-2 text-lg aria-pressed:border-pri aria-pressed:bg-pri aria-pressed:font-bold aria-pressed:text-onpri"
              >
                {COLUMN[s].title} <span className="tabular-nums">{byStatus[s].length}</span>
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-6 md:grid-cols-3 md:gap-5">
            {(Object.keys(COLUMN) as TicketStatus[]).map((s) => (
              <section key={s} aria-labelledby={`col-${s}`} className={phoneColumn === s ? "" : "hidden md:block"}>
                <h2 id={`col-${s}`} className="text-[26px]">
                  {COLUMN[s].title} <span className="text-mute tabular-nums">{byStatus[s].length}</span>
                </h2>
                {byStatus[s].length ? (
                  <ol className="grid gap-5">
                    {byStatus[s].map((t) => (
                      <li key={t.id}>
                        <TicketCard
                          ticket={t}
                          now={clock.now}
                          busy={busy.has(t.id)}
                          secondsLeft={secondsLeft(t.id)}
                          onPress={() => press(t)}
                          onUndo={() => stopCountdown(t.id)}
                        />
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-3 text-lg text-mute">Nothing here now.</p>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function TimeBadge({ orderedAt, now }: { orderedAt: string; now: number | null }) {
  if (now === null) return null;
  const level = timeLevel(minutesSince(orderedAt, now));
  const time = waitingFor(orderedAt, now);
  const style: Record<TimeLevel, string> = {
    ok: "text-lg",
    late: "rounded-lg border-2 border-[#2b0c18] bg-haldi px-2 text-lg font-bold",
    very_late: "rounded-lg border-2 border-[#7d0d0d] bg-[#b3261e] px-2 text-lg font-bold text-white",
  };
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 tabular-nums ${style[level]}`}>
      {level === "late" ? (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" strokeLinecap="round" />
        </svg>
      ) : level === "very_late" ? (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
          <path d="M12 2 1 21h22L12 2zm-1 7h2v6h-2V9zm0 8h2v2h-2v-2z" />
        </svg>
      ) : null}
      {LEVEL_WORD[level] ? `${LEVEL_WORD[level]}, ` : ""}
      {time}
    </span>
  );
}

function TicketCard({
  ticket,
  now,
  busy,
  secondsLeft,
  onPress,
  onUndo,
}: {
  ticket: Ticket;
  now: number | null;
  busy: boolean;
  /** Mark served countdown, or null. */
  secondsLeft: number | null;
  onPress: () => void;
  onUndo: () => void;
}) {
  return (
    <article
      aria-label={`${ticket.tableLabel}, KOT ${ticket.kotNo}`}
      className="kot-paper mt-3 rounded-t border border-b-0 border-[#d9c7a0] bg-[#fff1c9] px-4 pt-3 pb-6 text-[#2b0c18]"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <span className="font-display text-[34px] leading-none font-bold break-words">{ticket.tableLabel}</span>
        <TimeBadge orderedAt={ticket.orderedAt} now={now} />
      </div>
      <p className="mt-1 text-base">
        KOT {ticket.kotNo}, {ticket.stationName}
      </p>

      <ul className="my-2 grid gap-1.5 border-y border-dashed border-[#a78d55] py-2">
        {ticket.lines.map((l, i) => (
          <li key={i} className="text-[22px] leading-tight font-bold">
            <span className="tabular-nums">{l.qty} ×</span> {l.name}
            {l.options ? <span className="block text-lg font-normal text-[#6b4b2a]">{l.options}</span> : null}
          </li>
        ))}
      </ul>

      {ticket.note ? (
        <div className="mb-3 rounded-lg border-4 border-[#2b0c18] bg-haldi px-3 py-2">
          <span className="block text-sm font-bold tracking-wider uppercase">Note</span>
          <span className="text-xl font-bold">{ticket.note}</span>
        </div>
      ) : null}

      {secondsLeft !== null ? (
        <div className="grid gap-2">
          <p role="status" className="text-center text-xl font-bold">
            <span className="sr-only">Marking served. You can undo for 5 seconds.</span>
            <span aria-hidden="true">Served in {secondsLeft}…</span>
          </p>
          <button
            type="button"
            onClick={onUndo}
            className="min-h-16 w-full rounded-xl border-4 border-[#741338] bg-white text-xl font-bold text-[#741338]"
          >
            Undo
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={onPress}
          className="min-h-16 w-full rounded-xl border border-[#741338] bg-[#741338] text-xl font-bold text-white disabled:opacity-60"
        >
          {busy ? "Saving…" : COLUMN[ticket.status].action}
        </button>
      )}

      <Link
        href={`/dashboard/kitchen/kots/${ticket.id}/print`}
        target="_blank"
        className="mt-4 inline-flex min-h-12 items-center rounded-[10px] border border-[#a78d55] px-4 text-base font-medium"
      >
        Print KOT
      </Link>
    </article>
  );
}

function CookTogether({ tickets, stationName }: { tickets: Ticket[]; stationName: string }) {
  const totals = cookTogether(tickets);
  return (
    <section aria-labelledby="cook-title" className="mt-4">
      <h2 id="cook-title" className="text-[26px]">
        Cook together
      </h2>
      <p className="text-lg text-mute">Every dish still to cook in New and Cooking tickets. {stationName}.</p>
      {totals.length ? (
        <ul className="mt-3 divide-y divide-line rounded-[14px] border border-line">
          {totals.map((t) => (
            <li key={`${t.name}\n${t.options}`} className="flex gap-4 px-4 py-3">
              <span className="font-display w-20 shrink-0 text-right text-[36px] leading-none font-bold tabular-nums">{t.qty} ×</span>
              <div className="min-w-0 flex-1">
                <p className="text-2xl leading-tight font-bold">{t.name}</p>
                {t.options ? <p className="text-lg text-mute">{t.options}</p> : null}
                {t.notes.length ? (
                  <ul className="mt-2 grid gap-1.5">
                    {t.notes.map((n) => (
                      <li key={`${n.tableLabel}\n${n.note}`} className="rounded-lg border-4 border-[#2b0c18] bg-haldi px-3 py-1.5 text-xl font-bold text-[#2b0c18]">
                        {n.tableLabel}: {n.note}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-lg text-mute">Nothing to cook right now.</p>
      )}
    </section>
  );
}
