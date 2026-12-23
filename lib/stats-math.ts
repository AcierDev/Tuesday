import { laDayKey, shiftDayKey } from "@/lib/debt-metrics";
import { bucketDayCounts, planWeekKeyForDay, type DayBucket, type DayCounts } from "@/lib/production-metrics";

// The math behind single stats pages, shared by the website's pages and the
// app's (lib/server/stats-pages), so both always show the same numbers.

export const RECENT_VELOCITY_DAYS = 7;

// Squares glued: averages over working days only.
export type WorkingDayStats = {
  total: number;
  peak: number;
  average: number;
  median: number;
  recentAverage: number;
  priorAverage: number;
  daysWithValue: number;
};

export function summarizeWorkingDays(buckets: DayBucket[]): WorkingDayStats {
  if (buckets.length === 0) {
    return {
      total: 0, peak: 0, average: 0, median: 0,
      recentAverage: 0, priorAverage: 0, daysWithValue: 0,
    };
  }
  const values = buckets.map((b) => b.value);
  const total = values.reduce((s, v) => s + v, 0);
  const peak = Math.max(...values);

  const active = values.filter((v) => v > 0);
  const sorted = [...active].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length === 0
    ? 0
    : sorted.length % 2 === 0
      ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
      : sorted[mid] ?? 0;
  const average = active.length ? total / active.length : 0;

  const windowAverage = (slice: number[]) => {
    const a = slice.filter((v) => v > 0);
    return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
  };
  const recentAverage = windowAverage(values.slice(-RECENT_VELOCITY_DAYS));
  const priorSlice = values.slice(
    -RECENT_VELOCITY_DAYS * 2,
    -RECENT_VELOCITY_DAYS
  );
  const priorAverage = priorSlice.length
    ? windowAverage(priorSlice)
    : recentAverage;

  return {
    total, peak, average, median,
    recentAverage, priorAverage,
    daysWithValue: active.length,
  };
}

export const MONTH_NAMES_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
export const MONTH_NAMES_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export type WeekBucket = {
  weekStart: string; // planner week key: the Sunday inside a Sat → Fri week
  total: number;
  activeDays: number; // days with > 0 squares glued
  avgPerActiveDay: number;
};

// Group day buckets into planner weeks (Sat → Fri, keyed by the Sunday, same
// as the production planner and its week-history popover). Empty days don't
// count toward the per-active-day average — a 4-day work week and a 6-day
// work week stay directly comparable on the overlay line.
export function bucketToWeeks(buckets: DayBucket[]): WeekBucket[] {
  const map = new Map<string, { total: number; active: number }>();
  for (const b of buckets) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date)) continue;
    const weekKey = planWeekKeyForDay(b.date);
    const entry = map.get(weekKey) ?? { total: 0, active: 0 };
    entry.total += b.value;
    if (b.value > 0) entry.active += 1;
    map.set(weekKey, entry);
  }
  const weeks: WeekBucket[] = [];
  for (const [weekStart, { total, active }] of map.entries()) {
    weeks.push({
      weekStart,
      total,
      activeDays: active,
      avgPerActiveDay: active > 0 ? total / active : 0,
    });
  }
  weeks.sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
  return weeks;
}

export function ordinalSuffix(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return "th";
  switch (n % 10) {
    case 1: return "st";
    case 2: return "nd";
    case 3: return "rd";
    default: return "th";
  }
}

// Pick the month a planner week "belongs to" by looking only at its Mon-Thu
// (the shop's working days) — whichever month holds the majority of those
// four days wins, with a 2-2 split broken in favor of Thursday's month. Then
// count how many such majority-this-month weeks precede this one (inclusive)
// within that month to get the ordinal. `weekKey` is the planner week's
// Sunday; its Monday is the next day.
export function weekLabelInfo(weekKey: string): {
  ordinal: number;
  monthIndex: number;
  year: number;
} {
  const [y, m, d] = shiftDayKey(weekKey, 1).split("-").map(Number);
  const monday = new Date(Date.UTC(y!, m! - 1, d!));

  const counts: Record<string, number> = {};
  let thursdayKey = "";
  for (let i = 0; i < 4; i++) {
    const day = new Date(monday);
    day.setUTCDate(day.getUTCDate() + i);
    const key = `${day.getUTCFullYear()}-${day.getUTCMonth()}`;
    counts[key] = (counts[key] ?? 0) + 1;
    if (i === 3) thursdayKey = key;
  }
  let bestKey = thursdayKey;
  let bestCount = counts[thursdayKey] ?? 0;
  for (const k in counts) {
    if ((counts[k] ?? 0) > bestCount) {
      bestCount = counts[k]!;
      bestKey = k;
    }
  }
  const [yStr, mStr] = bestKey.split("-");
  const monthYear = Number(yStr);
  const monthIndex = Number(mStr);

  const isMajorityFor = (mon: Date): boolean => {
    let inMonth = 0;
    let thuInMonth = false;
    for (let i = 0; i < 4; i++) {
      const day = new Date(mon);
      day.setUTCDate(day.getUTCDate() + i);
      const sameMonth =
        day.getUTCFullYear() === monthYear &&
        day.getUTCMonth() === monthIndex;
      if (sameMonth) inMonth += 1;
      if (i === 3 && sameMonth) thuInMonth = true;
    }
    if (inMonth > 2) return true;
    if (inMonth === 2) return thuInMonth; // tie → Thursday wins
    return false;
  };

  const firstOfMonth = new Date(Date.UTC(monthYear, monthIndex, 1));
  const dow = firstOfMonth.getUTCDay();
  const daysSinceMonday = (dow + 6) % 7;
  const candidate = new Date(firstOfMonth);
  candidate.setUTCDate(candidate.getUTCDate() - daysSinceMonday);
  if (!isMajorityFor(candidate)) {
    candidate.setUTCDate(candidate.getUTCDate() + 7);
  }
  const ordinal =
    Math.round(
      (monday.getTime() - candidate.getTime()) / (7 * 24 * 60 * 60 * 1000)
    ) + 1;
  return { ordinal, monthIndex, year: monthYear };
}

// Daily snapshots (time debt, backlog). Carried-forward days don't count.
export type SnapshotPoint = { date: string; value: number | null; recorded?: boolean };

export interface SnapshotStats {
  peak: number;
  trough: number;
  average: number;
  median: number;
  startValue: number;
  endValue: number;
  deltaFromStart: number;
  daysAbove: number;
  daysAtZero: number;
  recordedDays: number;
  longestStreakAbove: number;
  biggestJump: number;
  biggestDrop: number;
  recentAverage: number;
  priorAverage: number;
}

export function summarizeSnapshots(series: SnapshotPoint[]): SnapshotStats {
  // Stats only consider days with real recorded snapshots — carry-forward
  // gap-fillers and pre-history nulls don't represent observed state.
  const recorded = series.filter(
    (p): p is SnapshotPoint & { value: number } =>
      p.recorded !== false && p.value !== null
  );
  if (recorded.length === 0) {
    return {
      peak: 0,
      trough: 0,
      average: 0,
      median: 0,
      startValue: 0,
      endValue: 0,
      deltaFromStart: 0,
      daysAbove: 0,
      daysAtZero: 0,
      recordedDays: 0,
      longestStreakAbove: 0,
      biggestJump: 0,
      biggestDrop: 0,
      recentAverage: 0,
      priorAverage: 0,
    };
  }
  const values = recorded.map((p) => p.value);
  const peak = Math.max(...values);
  const trough = Math.min(...values);
  const average = values.reduce((s, v) => s + v, 0) / values.length;

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
      : sorted[mid] ?? 0;

  const startValue = values[0] ?? 0;
  const endValue = values[values.length - 1] ?? 0;
  const deltaFromStart = endValue - startValue;

  let daysAbove = 0;
  let daysAtZero = 0;
  let currentStreak = 0;
  let longestStreakAbove = 0;
  for (const v of values) {
    if (v > 0) {
      daysAbove += 1;
      currentStreak += 1;
      if (currentStreak > longestStreakAbove) longestStreakAbove = currentStreak;
    } else {
      daysAtZero += 1;
      currentStreak = 0;
    }
  }

  let biggestJump = 0;
  let biggestDrop = 0;
  for (let i = 1; i < values.length; i++) {
    const a = values[i - 1] ?? 0;
    const b = values[i] ?? 0;
    const diff = b - a;
    if (diff > biggestJump) biggestJump = diff;
    if (diff < biggestDrop) biggestDrop = diff;
  }

  const recentSlice = values.slice(-RECENT_VELOCITY_DAYS);
  const priorSlice = values.slice(
    -RECENT_VELOCITY_DAYS * 2,
    -RECENT_VELOCITY_DAYS
  );
  const recentAverage = recentSlice.length
    ? recentSlice.reduce((s, v) => s + v, 0) / recentSlice.length
    : 0;
  const priorAverage = priorSlice.length
    ? priorSlice.reduce((s, v) => s + v, 0) / priorSlice.length
    : recentAverage;

  return {
    peak,
    trough,
    average,
    median,
    startValue,
    endValue,
    deltaFromStart,
    daysAbove,
    daysAtZero,
    recordedDays: recorded.length,
    longestStreakAbove,
    biggestJump,
    biggestDrop,
    recentAverage,
    priorAverage,
  };
}

export function formatSquares(n: number): string {
  if (n < 1000) return n.toString();
  return (n / 1000).toFixed(1) + "k";
}

// Days far from the usual throughput.
export const SIGMA_THRESHOLD = 2;

export function findAnomalies(buckets: DayBucket[]) {
  if (buckets.length === 0)
    return { buckets, mean: 0, stddev: 0, anomalies: [] };
  const values = buckets.map((b) => b.value);
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance =
    values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  const stddev = Math.sqrt(variance);
  const anomalies = buckets
    .map((b) => ({ ...b, z: stddev > 0 ? (b.value - mean) / stddev : 0 }))
    .filter((b) => Math.abs(b.z) >= SIGMA_THRESHOLD)
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  return { buckets, mean, stddev, anomalies };
}

// Best day, week and month ever, and shipping streaks.
export function computeRecords(summary: {
  completions: DayCounts;
  lifetimeCompleted: number;
  firstCompletedKey: string | null;
}) {
  const firstDate = summary.firstCompletedKey;
  if (summary.lifetimeCompleted === 0 || firstDate === null) {
    return {
      total: 0,
      bestDay: null as null | { date: string; count: number },
      bestWeek: null as null | { weekStart: string; count: number },
      bestMonth: null as null | { month: string; count: number },
      currentStreak: 0,
      longestStreak: 0,
      firstShipped: null as null | string,
    };
  }

  const today = laDayKey();
  const buckets = bucketDayCounts(summary.completions, firstDate, today);

  const bestDay = buckets.reduce(
    (best, b) => (b.value > (best?.count ?? 0) ? { date: b.date, count: b.value } : best),
    null as null | { date: string; count: number }
  );

  // Best week (7-day rolling)
  let bestWeek: { weekStart: string; count: number } | null = null;
  for (let i = 0; i + 6 < buckets.length; i++) {
    const sum = buckets.slice(i, i + 7).reduce((s, b) => s + b.value, 0);
    if (!bestWeek || sum > bestWeek.count) {
      bestWeek = { weekStart: buckets[i]!.date, count: sum };
    }
  }

  // Best calendar month
  const monthTotals = new Map<string, number>();
  for (const b of buckets) {
    const month = b.date.slice(0, 7);
    monthTotals.set(month, (monthTotals.get(month) ?? 0) + b.value);
  }
  let bestMonth: { month: string; count: number } | null = null;
  for (const [month, count] of monthTotals.entries()) {
    if (!bestMonth || count > bestMonth.count) bestMonth = { month, count };
  }

  // Streaks (consecutive days with ≥ 1 completion)
  let currentStreak = 0;
  let longestStreak = 0;
  let runningStreak = 0;
  for (const b of buckets) {
    if (b.value > 0) {
      runningStreak += 1;
      if (runningStreak > longestStreak) longestStreak = runningStreak;
    } else {
      runningStreak = 0;
    }
  }
  // Current streak: count back from today
  for (let i = buckets.length - 1; i >= 0; i--) {
    if ((buckets[i]?.value ?? 0) > 0) currentStreak += 1;
    else break;
  }

  return {
    total: summary.lifetimeCompleted,
    bestDay,
    bestWeek,
    bestMonth,
    currentStreak,
    longestStreak,
    firstShipped: firstDate,
  };
}

// The last year of completions, starting on a Sunday.
const ACTIVITY_YEAR_DAYS = 365;

export function activityYear(completions: DayCounts) {
  const today = laDayKey();
  // Align start to a Sunday so the calendar grid aligns properly.
  let start = shiftDayKey(today, -(ACTIVITY_YEAR_DAYS - 1));
  const [y, m, d] = start.split("-").map(Number);
  const dow = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  if (dow !== 0) start = shiftDayKey(start, -dow);
  const buckets = bucketDayCounts(completions, start, today);
  const max = Math.max(0, ...buckets.map((b) => b.value));
  return { buckets, max, start };
}
