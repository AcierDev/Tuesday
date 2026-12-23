import { dayDiffKeys, laDayKey, shiftDayKey } from "@/lib/debt-metrics";

// Time windows the stats pages offer, shared by the website and the app.

export interface RangeOption {
  key: string;
  label: string;
  // "rolling" → window ends today, length = `days`. "calendar" → explicit
  // start/end via `resolve`. Used to bucket the dropdown into two groups.
  group?: "rolling" | "calendar";
  days?: number;
  resolve?: (today: string) => { start: string; end: string };
}

// Calendar-period resolvers: each takes today's LA-local YYYY-MM-DD and
// returns an absolute [start, end] window. These are NOT rolling — "Last
// month" on May 31 and "Last month" on May 1 both resolve to the full
// prior month. `dayDiffKeys` gives the day count for chart bucketing.

function firstOfMonth(yyyy_mm_dd: string): string {
  return `${yyyy_mm_dd.slice(0, 7)}-01`;
}

function quarterStartKey(yyyy_mm_dd: string): string {
  const [y, m] = yyyy_mm_dd.split("-").map(Number);
  const qStartMonth = Math.floor(((m ?? 1) - 1) / 3) * 3 + 1;
  return `${y}-${String(qStartMonth).padStart(2, "0")}-01`;
}

function resolveMonthToDate(today: string) {
  return { start: firstOfMonth(today), end: today };
}
function resolveLastMonth(today: string) {
  const lastMonthEnd = shiftDayKey(firstOfMonth(today), -1);
  return { start: firstOfMonth(lastMonthEnd), end: lastMonthEnd };
}
function resolveQuarterToDate(today: string) {
  return { start: quarterStartKey(today), end: today };
}
function resolveLastQuarter(today: string) {
  const lastQEnd = shiftDayKey(quarterStartKey(today), -1);
  return { start: quarterStartKey(lastQEnd), end: lastQEnd };
}
function resolveYearToDate(today: string) {
  return { start: `${today.slice(0, 4)}-01-01`, end: today };
}
function resolveLastYear(today: string) {
  const prevYear = Number(today.slice(0, 4)) - 1;
  return { start: `${prevYear}-01-01`, end: `${prevYear}-12-31` };
}

export const RANGE_OPTIONS = [
  { key: "30d", label: "30 days", group: "rolling", days: 30 },
  { key: "90d", label: "90 days", group: "rolling", days: 90 },
  { key: "180d", label: "180 days", group: "rolling", days: 180 },
  { key: "365d", label: "365 days", group: "rolling", days: 365 },
  { key: "max", label: "Max (2 years)", group: "rolling", days: 730 },
  { key: "mtd", label: "Month to date", group: "calendar", resolve: resolveMonthToDate },
  { key: "lastMonth", label: "Last month", group: "calendar", resolve: resolveLastMonth },
  { key: "qtd", label: "Quarter to date", group: "calendar", resolve: resolveQuarterToDate },
  { key: "lastQuarter", label: "Last quarter", group: "calendar", resolve: resolveLastQuarter },
  { key: "ytd", label: "Year to date", group: "calendar", resolve: resolveYearToDate },
  { key: "lastYear", label: "Last year", group: "calendar", resolve: resolveLastYear },
] as const;

export type RangeKey = (typeof RANGE_OPTIONS)[number]["key"];
export const DEFAULT_RANGE: RangeKey = "30d";

// Resolves a range option to an absolute LA-local window. Rolling options
// (those with a `days` count) end at today; calendar options use their
// resolver. `days` is the inclusive day count of the window — used by
// API calls and chart bucketing.
export function resolveRange(
  opt: RangeOption,
  today: string = laDayKey()
): { start: string; end: string; days: number } {
  if (opt.resolve) {
    const win = opt.resolve(today);
    return { ...win, days: dayDiffKeys(win.start, win.end) + 1 };
  }
  const days = opt.days ?? 30;
  return { start: shiftDayKey(today, -(days - 1)), end: today, days };
}

// Convenience: look up an option by key (or fall back to the first option)
// and resolve it. Centralizes the lookup pattern that every stats page
// previously inlined.
export function resolveRangeKey(
  key: string,
  options: ReadonlyArray<RangeOption> = RANGE_OPTIONS,
  today: string = laDayKey()
): { start: string; end: string; days: number; label: string } {
  const opt = options.find((o) => o.key === key) ?? options[0]!;
  return { ...resolveRange(opt, today), label: opt.label };
}
