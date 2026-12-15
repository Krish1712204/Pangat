// India time (IST) is UTC+5:30 all year: India has no daylight saving.
// No imports, so Node's test runner can load it directly.

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "Today" in India: from midnight IST to the next midnight IST, as UTC times. */
export function istDayRange(now: Date): { start: Date; end: Date } {
  const istMs = now.getTime() + IST_OFFSET_MS;
  const startIst = istMs - (((istMs % DAY_MS) + DAY_MS) % DAY_MS);
  const start = new Date(startIst - IST_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function istParts(date: Date) {
  const d = new Date(date.getTime() + IST_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
}

/** "15 Dec 2026, 9:05 pm" in India time, the same on every computer. */
export function formatIstDateTime(date: Date): string {
  const p = istParts(date);
  return `${p.day} ${MONTHS[p.m]} ${p.y}, ${formatClock(p.h, p.min)}`;
}

/** "9:05 pm" in India time. */
export function formatIstTime(date: Date): string {
  const p = istParts(date);
  return formatClock(p.h, p.min);
}

function formatClock(h: number, min: number) {
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${pad(min)} ${h < 12 ? "am" : "pm"}`;
}
