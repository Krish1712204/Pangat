// Kitchen screen rules: ticket order, time levels, station filter,
// cook-together totals and the new-ticket sound.
// No imports, so Node's test runner can load it directly.
// Never any prices here: the kitchen does not get them.

export type TicketStatus = "new" | "cooking" | "ready";
export const STATUSES: readonly TicketStatus[] = ["new", "cooking", "ready"];

export type TicketLine = { name: string; options: string; qty: number };

export type Ticket = {
  id: string;
  kotNo: number;
  status: TicketStatus;
  stationId: string;
  stationName: string;
  tableLabel: string;
  orderNo: number;
  /** When the guest placed the order (server time, ISO). */
  orderedAt: string;
  /** The guest's note. It belongs to the whole order. */
  note: string;
  lines: TicketLine[];
};

// ---- Order -------------------------------------------------------------------

/** Oldest order first; for the same time, the lower KOT number first. */
export function sortTickets<T extends Pick<Ticket, "orderedAt" | "kotNo">>(tickets: readonly T[]): T[] {
  return [...tickets].sort((a, b) => Date.parse(a.orderedAt) - Date.parse(b.orderedAt) || a.kotNo - b.kotNo);
}

/** New, Cooking and Ready, each oldest first. */
export function columns(tickets: readonly Ticket[]): Record<TicketStatus, Ticket[]> {
  const sorted = sortTickets(tickets);
  return {
    new: sorted.filter((t) => t.status === "new"),
    cooking: sorted.filter((t) => t.status === "cooking"),
    ready: sorted.filter((t) => t.status === "ready"),
  };
}

// ---- Time --------------------------------------------------------------------

/** Both limits live here and nowhere else. */
export const LATE_MIN = 15;
export const VERY_LATE_MIN = 25;

export type TimeLevel = "ok" | "late" | "very_late";

/** Whole minutes since the order. now: the SERVER's time. */
export function minutesSince(orderedAt: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(orderedAt)) / 60_000));
}

export function timeLevel(minutes: number): TimeLevel {
  if (minutes >= VERY_LATE_MIN) return "very_late";
  if (minutes >= LATE_MIN) return "late";
  return "ok";
}

export const LEVEL_WORD: Record<TimeLevel, string> = { ok: "", late: "Late", very_late: "Very late" };

// ---- Station filter ----------------------------------------------------------

export const ALL_STATIONS = "all";

/** The saved choice, if that station still exists; otherwise all stations. */
export function pickStation(saved: unknown, stations: readonly { id: string }[]): string {
  return typeof saved === "string" && stations.some((s) => s.id === saved) ? saved : ALL_STATIONS;
}

export function forStation<T extends Pick<Ticket, "stationId">>(tickets: readonly T[], station: string): T[] {
  return station === ALL_STATIONS ? [...tickets] : tickets.filter((t) => t.stationId === station);
}

// ---- Cook together -----------------------------------------------------------

export type CookNote = { tableLabel: string; note: string };
export type CookTotal = { name: string; options: string; qty: number; notes: CookNote[] };

/**
 * Each dish still to cook (New and Cooking tickets), added up across tickets
 * when the name and options match. A ticket's note belongs to its whole
 * order, so it shows under every dish of that ticket. Biggest count first.
 */
export function cookTogether(tickets: readonly Ticket[]): CookTotal[] {
  const totals = new Map<string, CookTotal>();
  const noteKeys = new Map<string, Set<string>>();
  for (const ticket of sortTickets(tickets.filter((t) => t.status === "new" || t.status === "cooking"))) {
    const note = ticket.note.trim();
    for (const line of ticket.lines) {
      const key = `${line.name}\n${line.options}`;
      const total = totals.get(key) ?? { name: line.name, options: line.options, qty: 0, notes: [] };
      const seen = noteKeys.get(key) ?? new Set<string>();
      total.qty += line.qty;
      const noteKey = `${ticket.tableLabel}\n${note}`;
      if (note && !seen.has(noteKey)) {
        seen.add(noteKey);
        total.notes.push({ tableLabel: ticket.tableLabel, note });
      }
      totals.set(key, total);
      noteKeys.set(key, seen);
    }
  }
  return [...totals.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name) || a.options.localeCompare(b.options));
}

// ---- Sound -------------------------------------------------------------------

/**
 * For the chime after a load. waiting: tickets of the chosen station still in
 * New (it repeats while there are any). fresh: one of them was not seen before.
 */
export function newTicketAlert(tickets: readonly Ticket[], station: string, seen: ReadonlySet<string>): { waiting: number; fresh: boolean } {
  const waiting = forStation(tickets, station).filter((t) => t.status === "new");
  return { waiting: waiting.length, fresh: waiting.some((t) => !seen.has(t.id)) };
}

// ---- Mark served -------------------------------------------------------------

export const SERVE_DELAY_MS = 5_000;

/**
 * Countdowns to cancel after a load: the ticket is no longer in Ready
 * here, so another device moved it (or the table was cleared).
 */
export function movedElsewhere(counting: Iterable<string>, tickets: readonly Pick<Ticket, "id" | "status">[]): string[] {
  const ready = new Set(tickets.filter((t) => t.status === "ready").map((t) => t.id));
  return [...counting].filter((id) => !ready.has(id));
}

// ---- What the screen receives ------------------------------------------------

export type KitchenData = {
  /** Only used to listen for this restaurant's live updates. Actions never accept it. */
  restaurantId: string;
  /** The server's clock when this was loaded. Waiting times use it, not the tablet's clock. */
  serverNow: number;
  stations: { id: string; name: string }[];
  /** Not served, from tables with an open visit only. */
  tickets: Ticket[];
};
