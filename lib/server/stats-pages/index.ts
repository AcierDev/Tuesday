import { computeDebtBreakdown, dayDiffKeys, laDayKey, shiftDayKey } from "@/lib/debt-metrics";
import { DELIVERY_BRIEFING_CONFIG, DELIVERY_SEVERITY_LABELS, type DeliveryBriefingResponse, type DeliverySeverity } from "@/lib/delivery-briefing";
import {
  bucketDayCounts,
  bucketDayCountsByDayOfWeek,
  bucketOnTimeDaysByWeek,
  computeHealthScore,
  onTimeStatsFromDays,
  parseSquareSize,
  recentGluedWindow,
  sumDayCounts,
  summarizeDayBuckets,
  summarizeGluedForecast,
  type HealthBreakdownRow,
  type LeadTimeRow,
} from "@/lib/production-metrics";
import type { GluedWindow } from "@/lib/server/glued-stats";
import { computeForecastView, computeHealthWhatIfView, computeLateView, computeTodayView } from "@/lib/server/stats-views/active";
import { computeBottlenecksView, computeLeadTimeView, computeMixView, computeQualityView, computeTrendingView, computeWipView, type TrendRow } from "@/lib/server/stats-views/history";
import { activeItems } from "@/lib/server/stats-views/shared";
import { computeDeliveryView, computeMapView, computeShippingView } from "@/lib/server/stats-views/shipping";
import { computeSummaryView } from "@/lib/server/stats-views/summary";
import {
  activityYear,
  bucketToWeeks,
  computeRecords,
  findAnomalies,
  formatSquares,
  MONTH_NAMES_FULL,
  MONTH_NAMES_SHORT,
  ordinalSuffix,
  SIGMA_THRESHOLD,
  summarizeSnapshots,
  summarizeWorkingDays,
  weekLabelInfo,
  type SnapshotPoint,
} from "@/lib/stats-math";
import { DEFAULT_RANGE, RANGE_OPTIONS, resolveRangeKey, type RangeOption } from "@/lib/stats-range";
import { ItemStatus, type Activity, type Item, type OrderTrackingInfo } from "@/typings/types";

import { dayText, designSwatch, dollars, plural, signed, statusCell, statusColor, type Block, type Cell, type StatsPage, type Tone } from "./blocks";

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 📊 STATS PAGES FOR THE APP — the website's pages as ready-made parts ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

// Every number comes from the functions the website's pages use.

export type PageSources = {
  items: () => Promise<Item[]>;
  statusActivities: () => Promise<Activity[]>;
  trackers: () => Promise<OrderTrackingInfo[]>;
  glued: (start: string, end: string) => Promise<GluedWindow>;
  debt: (start: string, end: string) => Promise<SnapshotPoint[]>;
  backlog: (start: string, end: string) => Promise<SnapshotPoint[]>;
  briefing: () => Promise<DeliveryBriefingResponse | null>;
};

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ ⚙️ CONFIG                                                            ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const SHOP_TIME_ZONE = "America/Los_Angeles";
const COLOR = {
  rose: "#fb7185", red: "#f87171", sky: "#38bdf8", blue: "#60a5fa", deepBlue: "#3b82f6", green: "#34d399", emerald: "#10b981",
  amber: "#fbbf24", fuchsia: "#d946ef", violet: "#a78bfa", teal: "#2dd4bf", pink: "#f472b6", slate: "#94a3b8", dim: "#64748b",
} as const;
const HEALTH_COLORS: Record<string, string> = {
  "On-time rate": COLOR.sky, "Time Debt": COLOR.rose, "Late items": COLOR.amber, Velocity: COLOR.violet, "Forecast drift": COLOR.teal,
};
const HEALTH_GOOD = 85, HEALTH_BAD = 60, HEALTH_OK = 70, HEALTH_EXCELLENT = 95, HEALTH_FULL_SHARE = 0.95, HEALTH_CHANGE_MIN = 0.05;
const ON_TIME_GOOD = 90, ON_TIME_BAD = 70, PERCENT = 100;
const WORKING_DAYS_PER_WEEK = 4; // The planner's Monday to Thursday week.
const ITEM_VELOCITY_STEP = 0.5, SQUARE_VELOCITY_STEP = 5, BACKLOG_VELOCITY_STEP = 10;
const TOP_DAYS_LIMIT = 10, TOP_BACKLOG_LIMIT = 25, STALE_DAYS = 7, GOALS_DAYS = 30, DAYS_PER_WEEK = 7, YEAR_DAYS = 365;
const TRANSIT_FAST_DAYS = 3, TRANSIT_SLOW_DAYS = 7, PATTERN_STRONG = 80, PATTERN_FAIR = 40;
// Far past what the shop has, so lists are whole like the website's. It only stops a runaway answer.
const TABLE_LIMIT = 2000, GLUED_DAY_LIMIT = 400;
const BACKLOG_STATUSES = [ItemStatus.New, ItemStatus.OnDeck, ItemStatus.Wip];
const DEFAULT_GOALS = { weeklyThroughput: 50, onTimePct: 95, maxLeadDays: 14 };

const GLUED_RANGES: readonly RangeOption[] = [{ key: "7d", label: "7 days", group: "rolling", days: 7 }, ...RANGE_OPTIONS];
const YEAR_RANGES = RANGE_OPTIONS.filter((o) => ["30d", "90d", "180d", "mtd", "qtd", "ytd"].includes(o.key));
const TREND_WINDOWS = [{ key: "30d", label: "30d", days: 30 }, { key: "90d", label: "90d", days: 90 }];

type Range = { start: string; end: string; days: number; label: string; today: string; pick: NonNullable<StatsPage["choices"]> };
type PageBuilder = (sources: PageSources, range: Range) => Promise<StatsPage>;
type PageEntry = { ranges?: readonly RangeOption[]; initial?: string; build: PageBuilder };

const n = (value: number) => value.toLocaleString("en-US");
const items = (count: number | string) => `${count} items`;
const positive = (value: number): Tone => (value > 0 ? "bad" : "good");
const onTimeTone = (pct: number | null): Tone => (pct === null ? "neutral" : pct >= ON_TIME_GOOD ? "good" : pct < ON_TIME_BAD ? "bad" : "neutral");
const healthTone = (score: number): Tone => (score >= HEALTH_GOOD ? "good" : score < HEALTH_BAD ? "bad" : "warn");
const quiet = (text: string): Cell => ({ text, quiet: true });
const due = (item: { dueDate?: string }) => quiet(item.dueDate?.slice(0, 10) ?? "—");
const name = (item: { customerName?: string }): Cell => ({ text: item.customerName || "—" });
const trimmed = <T>(rows: T[], word = "item") => (rows.length > TABLE_LIMIT ? `First ${TABLE_LIMIT} of ${n(rows.length)}` : plural(rows.length, word));
const velocity = (stats: { recentAverage: number; priorAverage: number }) => stats.recentAverage - stats.priorAverage;

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 📸 SNAPSHOT                                                          ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const SEVERITY_TONE: Record<DeliverySeverity, Tone> = { critical: "bad", behind: "bad", watch: "warn", on_track: "good", unknown: "neutral" };

function briefingBlock(response: DeliveryBriefingResponse | null, today: string): Block {
  const title = "Are we getting orders out on time?";
  const report = response?.report;
  if (!report) {
    return { kind: "report", title, tone: "neutral", tiles: [], notes: [], text: response?.pending ? "Preparing today’s delivery briefing…" : "The delivery briefing could not be loaded." };
  }
  const { metrics } = report;
  const stale = report.date !== today;
  const config = DELIVERY_BRIEFING_CONFIG;
  const change = report.overdueChange;
  return {
    kind: "report",
    title,
    tone: SEVERITY_TONE[report.severity],
    badge: `${stale ? "Last report: " : ""}${DELIVERY_SEVERITY_LABELS[report.severity]}`,
    text: report.summary,
    tiles: [
      { label: "Overdue now", value: n(metrics.overdue), sub: `of ${metrics.active} active items`, tone: metrics.overdue > 0 ? "bad" : "neutral", open: "on-time" },
      { label: "Oldest delay", value: `${metrics.oldestOverdueDays} days`, sub: `${metrics.overdueDays} total overdue days`, tone: metrics.oldestOverdueDays > 0 ? "bad" : "neutral", open: "on-time" },
      { label: `Due next ${config.upcomingDays} days`, value: n(metrics.dueSoon), sub: "includes today · excludes overdue", open: "planner" },
      { label: `On time · prior ${config.historyDays} days`, value: metrics.onTimePercent === null ? "—" : `${metrics.onTimePercent.toFixed(0)}%`, sub: `${metrics.shippedWithDueDate} dated completions${metrics.shippedWithDueDate < config.minimumShippingSample ? " · small sample" : ""}`, open: "on-time" },
    ],
    notes: [
      [
        change === null ? "Yesterday comparison unavailable" : change === 0 ? "Overdue count unchanged from yesterday" : `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} overdue than yesterday`,
        `${metrics.overdueReadyToShip} overdue at the door · ${metrics.overduePackaging} in packaging`,
        ...(metrics.missingDueDate > 0 ? [`${metrics.missingDueDate} active items missing valid deadlines`] : []),
      ].join("   "),
      `${report.source === "ai" ? "AI summary" : "Calculated summary · AI unavailable"} · As of ${new Date(report.recordedAt).toLocaleString("en-US", { timeZone: SHOP_TIME_ZONE, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })}`,
      ...(stale ? ["Today’s refresh is pending. Showing the last available report."] : []),
    ],
  };
}

const overview: PageBuilder = async (s, r) => {
  const window = recentGluedWindow(r.today);
  const [all, glued, recent, debt, backlog, briefing] = await Promise.all([s.items(), s.glued(r.start, r.end), s.glued(window.start, window.end), s.debt(r.start, r.end), s.backlog(r.start, r.end), s.briefing()]);
  const summary = computeSummaryView(all);
  const open = summary.openOrders;
  const buckets = bucketDayCounts(summary.completions, r.start, r.end);
  const done = summarizeDayBuckets(buckets);
  const onTime = onTimeStatsFromDays(summary.onTime, r.start, r.end);
  const health = computeHealthScore(all).total;
  const pace = summarizeGluedForecast(recent.buckets, r.today).weightedAvgActive;
  const dates = Array.from({ length: r.days }, (_, i) => shiftDayKey(r.start, i));
  const along = (rows: { date: string; value: number | null }[], missing: number | null) => {
    const byDate = new Map(rows.map((row) => [row.date, row.value]));
    return dates.map((date) => byDate.get(date) ?? missing);
  };
  return {
    eyebrow: `At a glance · ${r.label.toLowerCase()}`,
    headline: `${done.total} items shipped, ${open.wipTotal} in flight`,
    notes: [
      `${n(sumDayCounts(summary.shippedSquares, r.start, r.end))} sq shipped, ${n(open.backlogSquares)} sq backlog`,
      ...(pace > 0 ? [`≈ ${(open.backlogSquares / (pace * WORKING_DAYS_PER_WEEK)).toFixed(1)} weeks to clear at ${n(Math.round(pace))} sq / working day · ${WORKING_DAYS_PER_WEEK}-day week`] : []),
    ],
    blocks: [
      briefingBlock(briefing, r.today),
      { kind: "tiles", tiles: [
        { label: "Time Debt", value: `${open.debt} d`, sub: "overdue", tone: positive(open.debt), open: "debt" },
        { label: "Late now", value: items(open.lateNow), sub: "past due", tone: positive(open.lateNow), open: "on-time" },
        { label: "Avg / day", value: items(done.average.toFixed(1)), sub: `${done.total} this period`, open: "throughput" },
        { label: "On-time", value: onTime.onTimePct === null ? "—" : `${Math.round(onTime.onTimePct)}%`, sub: `of ${onTime.total} shipped`, tone: onTimeTone(onTime.onTimePct), open: "on-time" },
        { label: "WIP", value: items(open.wipTotal), sub: "active", open: "wip" },
        { label: "Health", value: `${health}`, sub: "/ 100", tone: healthTone(health) === "warn" ? "neutral" : healthTone(health), open: "health" },
      ] },
      { kind: "combined", title: `${r.label} combined trend`, dates, series: [
        { key: "debt", label: "Time Debt", color: "#f43f5e", values: along(debt, null), format: { after: " d" } },
        { key: "shipped", label: "Shipped", color: COLOR.deepBlue, values: along(buckets, 0), format: { after: " items" } },
        { key: "onTime", label: "On-time %", color: COLOR.emerald, values: along(bucketOnTimeDaysByWeek(summary.onTime, r.start, r.end), null), format: { after: "%" } },
        { key: "glued", label: "Glued", color: COLOR.amber, values: along(glued.buckets, 0), format: { after: " sq" } },
        { key: "backlog", label: "Backlog", color: COLOR.fuchsia, values: along(backlog, null), format: { after: " sq" } },
      ] },
    ],
  };
};

const LATE_COLUMNS = [{ title: "Customer" }, { title: "Status" }, { title: "Due" }];

const today: PageBuilder = async (s, r) => {
  const view = computeTodayView(await s.items());
  const table = <T>(title: string, rows: T[], cells: (row: T) => Cell[]): Block => ({ kind: "table", title, count: trimmed(rows), columns: [...LATE_COLUMNS, { title: "", right: true }], rows: rows.slice(0, TABLE_LIMIT).map(cells), empty: "None." });
  return {
    eyebrow: "Today",
    headline: dayText(r.today, { weekday: "long", month: "long", day: "numeric" }),
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Completed today", value: n(view.completedToday), tone: view.completedToday > 0 ? "good" : "neutral" },
        { label: "Due today", value: n(view.dueToday.length) },
        { label: "Late now", value: n(view.lateNow.length), tone: positive(view.lateNow.length) },
        { label: "At risk", value: n(view.atRisk.length), sub: `due in ≤${view.atRiskDays}d` },
      ] },
      table("Due today", view.dueToday, (item) => [name(item), statusCell(item.status), due(item), { text: "today" }]),
      table("Late now", view.lateNow, ({ item, daysLate }) => [name(item), statusCell(item.status), due(item), { text: `−${daysLate}d`, tone: "bad" }]),
      table("At risk", view.atRisk, ({ item, daysToDue }) => [name(item), statusCell(item.status), due(item), { text: `${daysToDue}d` }]),
    ],
  };
};

const glued: PageBuilder = async (s, r) => {
  const window = recentGluedWindow(r.today);
  const [data, recent] = await Promise.all([s.glued(r.start, r.end), s.glued(window.start, window.end)]);
  const stats = summarizeWorkingDays(data.buckets);
  const forecast = summarizeGluedForecast(recent.buckets, r.today);
  const daily = r.pick.value === "7d";
  const change = velocity(stats);
  const byDay = new Map<string, GluedWindow["events"]>();
  for (const event of data.events) byDay.set(event.dayKey, [...(byDay.get(event.dayKey) ?? []), event]);
  const days = [...byDay.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
  const chart: Block = daily
    ? { kind: "bars", title: `Daily squares · ${r.label}`, color: COLOR.sky, empty: "No glued events in this range yet.", bars: data.buckets.map((b) => ({ label: dayText(b.date, { month: "short", day: "numeric" }), detail: `${dayText(b.date, { weekday: "short", month: "long", day: "numeric" })} · ${plural(b.value, "square")}`, value: b.value })) }
    : { kind: "bars", title: `Weekly squares · ${r.label}`, color: COLOR.sky, lineColor: COLOR.amber, barName: "Total / week", lineName: "Avg / active day", empty: "No glued events in this range yet.", bars: bucketToWeeks(data.buckets).map((w) => {
        const { ordinal, monthIndex } = weekLabelInfo(w.weekStart);
        return { label: `${MONTH_NAMES_SHORT[monthIndex]} W${ordinal}`, detail: `${ordinal}${ordinalSuffix(ordinal)} week of ${MONTH_NAMES_FULL[monthIndex]} · ${n(w.total)} sq total · ${w.avgPerActiveDay.toFixed(1)} sq/day over ${plural(w.activeDays, "active day")}`, value: w.total, line: w.avgPerActiveDay };
      }) };
  const slice = (label: string, weight: number, average: number, total: number, active: number) => ({ label: `${label} · weight ${weight}×`, value: active > 0 ? `${n(Math.round(average))} sq/day` : "—", sub: `${n(total)} sq · ${plural(active, "active day")}` });
  const weights = (forecast.recentActiveDays > 0 ? forecast.recentWeight : 0) + (forecast.olderActiveDays > 0 ? forecast.olderWeight : 0);
  return {
    eyebrow: `Squares glued · ${r.label}`,
    headline: n(stats.total),
    unit: stats.total === 1 ? "square" : "squares",
    big: true,
    notes: [`${plural(data.events.length, "order")} · across ${plural(stats.daysWithValue, "active day")}`],
    blocks: [
      chart,
      { kind: "tiles", tiles: [
        { label: "Peak day", value: `${n(stats.peak)} sq`, sub: "best single day" },
        { label: "Avg / working day", value: `${stats.average.toFixed(1)} sq`, sub: `median ${stats.median.toFixed(0)} sq · ${plural(stats.daysWithValue, "day")}` },
        { label: "7-day velocity", value: `${signed(change, Math.abs(change).toFixed(1))} sq`, sub: "vs prior 7d / working day", tone: change > SQUARE_VELOCITY_STEP ? "good" : change < -SQUARE_VELOCITY_STEP ? "bad" : "neutral" },
      ] },
      { kind: "report", title: "Recency-weighted forecast", badge: `${n(Math.round(forecast.weightedAvgActive))} sq/day`, tone: "good",
        text: `Per-active-day average from the last ${forecast.recentWindowDays + forecast.olderWindowDays} days, with the most recent ${forecast.recentWindowDays} days counted ${forecast.recentWeight}× to track current capacity.`,
        tiles: [
          slice(`Prior ${forecast.olderWindowDays}d`, forecast.olderWeight, forecast.olderAvgActive, forecast.olderTotal, forecast.olderActiveDays),
          slice(`Recent ${forecast.recentWindowDays}d`, forecast.recentWeight, forecast.recentAvgActive, forecast.recentTotal, forecast.recentActiveDays),
        ],
        notes: [`${Math.round(forecast.recentAvgActive)} × ${forecast.recentWeight} + ${Math.round(forecast.olderAvgActive)} × ${forecast.olderWeight} ÷ ${weights || 1} = ${Math.round(forecast.weightedAvgActive)} sq/day`] },
      { kind: "text", title: "Timeline", lines: [days.length ? `${plural(data.events.length, "order")} · ${plural(days.length, "day")}${days.length > GLUED_DAY_LIMIT ? `, newest ${GLUED_DAY_LIMIT} shown` : ""}` : "No orders glued in this range."] },
      ...days.slice(0, GLUED_DAY_LIMIT).map(([date, events]): Block => ({
        kind: "table",
        title: dayText(date, { weekday: "long", month: "short", day: "numeric", year: "numeric" }),
        count: `${plural(events.reduce((sum, e) => sum + e.squares, 0), "square")} · ${plural(events.length, "order")}`,
        columns: [{ title: "Time" }, { title: "Customer" }, { title: "Design" }, { title: "Size" }, { title: "Squares", right: true }],
        rows: events.map((e) => [quiet(new Date(e.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: SHOP_TIME_ZONE })), { text: e.customerName || "—" }, { text: e.design || "—" }, quiet(e.size || "—"), { text: n(e.squares) }]),
        empty: "",
      })),
      { kind: "text", quiet: true, lines: ["An order counts only if its current status is Packaging / At The Door / Done. If it bounced back to Wip it stops counting until the next forward move. The day shown is the planner day the order sits in (locked once past Wip); orders with no planner placement fall back to the status-change day. Only orders with simple W × H sizes contribute; named/custom sizes are excluded."] },
    ],
  };
};

const health: PageBuilder = async (s) => {
  const score = computeHealthScore(await s.items());
  const share = (row: HealthBreakdownRow) => (row.earned / row.weight) * PERCENT;
  const weakest = [...score.breakdown].sort((a, b) => share(a) - share(b))[0];
  const grade = score.total >= HEALTH_EXCELLENT ? "Excellent" : score.total >= HEALTH_GOOD ? "Healthy" : score.total >= HEALTH_OK ? "OK" : score.total >= HEALTH_BAD ? "Caution" : "Needs attention";
  return {
    eyebrow: "Health score · last 30 days",
    headline: `${score.total}`,
    unit: `/100 · ${grade}`,
    tone: healthTone(score.total),
    big: true,
    notes: weakest ? [share(weakest) >= HEALTH_FULL_SHARE * PERCENT ? "Every component is in good shape." : `Biggest drag: ${weakest.label.toLowerCase()} (${Math.round(weakest.earned)}/${weakest.weight} pts).`] : [],
    blocks: [
      { kind: "parts", lost: Math.max(0, PERCENT - score.total), parts: score.breakdown.map((b) => ({ label: b.label, earned: b.earned, weight: b.weight, color: HEALTH_COLORS[b.label] ?? COLOR.slate })) },
      { kind: "grades", grades: score.breakdown.map((b) => ({ label: b.label, earned: `${Math.round(b.earned)}`, weight: `of ${b.weight} pts`, share: share(b), tone: healthTone(share(b)), actual: b.actual, target: b.target, hint: b.hint })) },
    ],
  };
};

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🛠️ OPERATIONS                                                        ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const debt: PageBuilder = async (s, r) => {
  const [all, series] = await Promise.all([s.items(), s.debt(r.start, r.end)]);
  const { total } = computeDebtBreakdown(activeItems(all));
  const late = computeLateView(all).rows;
  const stats = summarizeSnapshots(series);
  const change = velocity(stats);
  const freePct = stats.recordedDays ? Math.round((stats.daysAtZero / stats.recordedDays) * PERCENT) : 0;
  const what = computeHealthWhatIfView(all);
  const gain = (score: { total: number }) => (score.total > what.current.total ? `+${score.total - what.current.total} pts` : "no change");
  const rows = what.current.breakdown.flatMap((row, i) => {
    const after = what.ifDebtCleared.breakdown[i];
    return after && Math.abs(after.earned - row.earned) >= HEALTH_CHANGE_MIN ? [`${row.label} ${row.earned.toFixed(1)} → ${after.earned.toFixed(1)}`] : [];
  });
  return {
    eyebrow: "Total overdue time debt",
    headline: total > 0 ? `−${total}` : "0",
    unit: total === 1 ? "day" : "days",
    tone: total > 0 ? "bad" : "good",
    big: true,
    notes: [`Across ${plural(late.length, "overdue item")}`],
    blocks: [
      ...(total > 0 ? [{ kind: "report", title: "Health if debt cleared", tone: "good", badge: `Currently ${what.current.total}`, text: rows.join("   ·   "), tiles: [
        { label: "Debt cleared", value: `${what.ifDebtCleared.total} / 100`, sub: gain(what.ifDebtCleared), tone: "good" },
        { label: "Debt-free 1 week", value: `${what.ifOneWeek.total} / 100`, sub: gain(what.ifOneWeek), tone: "good" },
        { label: "Debt-free 2 weeks", value: `${what.ifTwoWeeks.total} / 100`, sub: gain(what.ifTwoWeeks), tone: "good" },
      ], notes: ["Recent shipments retroactively count as on-time (couldn’t have shipped late without the item being briefly overdue)."] } satisfies Block] : []),
      { kind: "line", title: `${r.label} trend`, color: COLOR.red, points: series.map(({ date, value }) => ({ date, value })), format: { after: " d" }, empty: "No time debt history yet. Check back tomorrow." },
      { kind: "tiles", tiles: [
        { label: `${r.label} peak`, value: `${stats.peak} d`, sub: "worst day" },
        { label: `${r.label} avg`, value: `${Math.round(stats.average)} d`, sub: `median ${Math.round(stats.median)} d` },
        { label: "Δ vs start", value: `${signed(stats.deltaFromStart, `${Math.abs(stats.deltaFromStart)}`)} d`, sub: `from ${stats.startValue} d`, tone: stats.deltaFromStart < 0 ? "good" : stats.deltaFromStart > 0 ? "bad" : "neutral" },
        { label: "7-day velocity", value: `${signed(change, `${Math.abs(Math.round(change))}`)} d`, sub: "vs prior 7d", tone: change < -ITEM_VELOCITY_STEP ? "good" : change > ITEM_VELOCITY_STEP ? "bad" : "neutral" },
        { label: "Time-debt-free days", value: `${stats.daysAtZero} d`, sub: `${freePct}% of ${stats.recordedDays} tracked`, tone: freePct > 0 ? "good" : "neutral" },
        { label: "Days in time debt", value: `${stats.daysAbove} d`, sub: `${stats.recordedDays ? PERCENT - freePct : 0}% of ${stats.recordedDays} tracked`, tone: stats.daysAbove > 0 ? "bad" : "neutral" },
        { label: "Longest time debt streak", value: `${stats.longestStreakAbove} d`, sub: "consecutive days", tone: stats.longestStreakAbove > 0 ? "bad" : "neutral" },
        { label: "Biggest swings", value: `+${stats.biggestJump} / −${Math.abs(stats.biggestDrop)} d`, sub: "day-over-day" },
      ] },
      lateTable("Overdue items", "Days overdue", late, "No overdue items right now."),
    ],
  };
};

function lateTable(title: string, column: string, rows: ReturnType<typeof computeLateView>["rows"], empty: string): Block {
  return { kind: "table", title, count: trimmed(rows), columns: [...LATE_COLUMNS, { title: column, right: true }], empty, rows: rows.slice(0, TABLE_LIMIT).map(({ item, daysLate }) => [name(item), statusCell(item.status), due(item), { text: `−${daysLate}`, tone: "bad" }]) };
}

const backlog: PageBuilder = async (s, r) => {
  const [all, series] = await Promise.all([s.items(), s.backlog(r.start, r.end)]);
  const rows = all.flatMap((item) => {
    const size = BACKLOG_STATUSES.includes(item.status) ? parseSquareSize(item.size) : null;
    return size ? [{ item, squares: size.squares }] : [];
  }).sort((a, b) => b.squares - a.squares);
  const total = rows.reduce((sum, row) => sum + row.squares, 0);
  const stats = summarizeSnapshots(series);
  const change = velocity(stats);
  const sq = (value: number) => `${formatSquares(value)} sq`;
  return {
    eyebrow: "Current backlog",
    headline: formatSquares(total),
    unit: total === 1 ? "square" : "squares",
    tone: total > 0 ? "neutral" : "good",
    big: true,
    notes: [`Across ${plural(rows.length, "item")} in New / On Deck / WIP`],
    blocks: [
      { kind: "line", title: `${r.label} trend`, color: COLOR.sky, points: series.map(({ date, value }) => ({ date, value })), format: { after: " sq", short: true }, empty: "No backlog history yet. Check back tomorrow." },
      { kind: "tiles", tiles: [
        { label: `${r.label} peak`, value: sq(stats.peak), sub: "biggest day" },
        { label: `${r.label} trough`, value: sq(stats.trough), sub: "smallest day" },
        { label: `${r.label} avg`, value: sq(Math.round(stats.average)), sub: `median ${sq(Math.round(stats.median))}` },
        { label: "7-day velocity", value: signed(change, sq(Math.abs(Math.round(change)))), sub: "vs prior 7d", tone: change < -BACKLOG_VELOCITY_STEP ? "good" : change > BACKLOG_VELOCITY_STEP ? "bad" : "neutral" },
        { label: "Biggest drop", value: `−${sq(Math.abs(stats.biggestDrop))}`, sub: "day-over-day", tone: stats.biggestDrop < 0 ? "good" : "neutral" },
      ] },
      { kind: "cards", title: "By status (today)", empty: "No backlog right now. Nice work.", cards: total === 0 ? [] : BACKLOG_STATUSES.map((status) => {
        const own = rows.filter((row) => row.item.status === status);
        const squares = own.reduce((sum, row) => sum + row.squares, 0);
        const share = Math.round((squares / total) * PERCENT);
        return { title: status, value: formatSquares(squares), unit: "sq", detail: `${plural(own.length, "item")} · ${share}%`, share, color: statusColor(status) };
      }) },
      { kind: "table", title: "Top backlog items", count: rows.length ? `Showing ${Math.min(rows.length, TOP_BACKLOG_LIMIT)} of ${rows.length}` : "—", columns: [{ title: "Customer" }, { title: "Status" }, { title: "Size" }, { title: "Squares", right: true }], empty: "No backlog items right now.", rows: rows.slice(0, TOP_BACKLOG_LIMIT).map(({ item, squares }) => [name(item), statusCell(item.status), quiet(item.size || "—"), { text: n(squares) }]) },
    ],
  };
};

const wip: PageBuilder = async (s) => {
  const [all, activities] = await Promise.all([s.items(), s.statusActivities()]);
  const { rows } = computeWipView(all, activities);
  const stale = rows.filter((row) => row.daysInStatus >= STALE_DAYS).length;
  const oldest = Math.max(0, ...rows.map((row) => row.daysInStatus));
  return {
    eyebrow: "WIP & Aging",
    headline: `${rows.length} active items`,
    notes: ["Sorted by time stuck in current status"],
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Active items", value: items(rows.length) },
        { label: `Stale (≥${STALE_DAYS}d)`, value: items(stale), tone: positive(stale) },
        { label: "Avg age", value: `${(rows.length ? rows.reduce((sum, row) => sum + row.daysInStatus, 0) / rows.length : 0).toFixed(1)} d`, sub: "in status" },
        { label: "Oldest", value: `${oldest.toFixed(1)} d`, sub: "in status", tone: oldest > STALE_DAYS ? "bad" : "neutral" },
      ] },
      { kind: "table", title: "Items by age", count: trimmed(rows), columns: [{ title: "Customer" }, { title: "Status" }, { title: "Days in status", right: true }], empty: "No active items.", rows: rows.slice(0, TABLE_LIMIT).map(({ item, daysInStatus }) => [name(item), statusCell(item.status), { text: `${daysInStatus.toFixed(1)} d`, tone: daysInStatus >= STALE_DAYS ? "bad" : "neutral" }]) },
    ],
  };
};

const bottlenecks: PageBuilder = async (s) => {
  const [all, activities] = await Promise.all([s.items(), s.statusActivities()]);
  const { rows } = computeBottlenecksView(all, activities);
  const most = Math.max(0, ...rows.map((row) => row.avgDays));
  return {
    eyebrow: "Bottlenecks",
    headline: rows[0] ? `${rows[0].status} avg ${rows[0].avgDays.toFixed(1)} d` : "—",
    notes: ["Avg time spent in each status, slowest first"],
    blocks: [{ kind: "meters", title: "Time in each status", empty: "No status history yet.", rows: rows.map((row) => ({ label: row.status, detail: `avg ${row.avgDays.toFixed(1)} d · median ${row.medianDays.toFixed(1)} d · ${row.count} segments`, share: most ? (row.avgDays / most) * PERCENT : 0, color: statusColor(row.status), tinted: true })) }],
  };
};

const anomalies: PageBuilder = async (s, r) => {
  const data = findAnomalies(bucketDayCounts(computeSummaryView(await s.items()).completions, r.start, r.end));
  return {
    eyebrow: "Anomalies",
    headline: plural(data.anomalies.length, "unusual day"),
    notes: [`≥${SIGMA_THRESHOLD}σ from mean throughput`],
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Mean / day", value: items(data.mean.toFixed(1)) },
        { label: "Std dev", value: items(data.stddev.toFixed(1)) },
        { label: "Anomaly threshold", value: `±${items((SIGMA_THRESHOLD * data.stddev).toFixed(1))}`, sub: "from mean" },
      ] },
      { kind: "table", title: "Outlier days", columns: [{ title: "Date" }, { title: "Items", right: true }, { title: "σ from mean", right: true }], empty: "No anomalies in this range.", rows: data.anomalies.map((a) => [{ text: dayText(a.date) }, { text: n(a.value) }, { text: `${a.z > 0 ? "+" : ""}${a.z.toFixed(2)}σ`, tone: a.z > 0 ? "good" : "bad" }]) },
    ],
  };
};

const quality: PageBuilder = async (s) => {
  const [all, activities] = await Promise.all([s.items(), s.statusActivities()]);
  const view = computeQualityView(all, activities);
  return {
    eyebrow: "Quality",
    headline: `${view.total} reversals`,
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Reversals", value: n(view.total), sub: "status moved backwards", tone: positive(view.total) },
        { label: "Items reversed", value: n(view.distinctItems), sub: "distinct items" },
      ] },
      { kind: "table", title: "Recent reversals", columns: [{ title: "When" }, { title: "Customer" }, { title: "From" }, { title: "To" }], empty: "No status reversals.", rows: view.recent.map((e) => [quiet(new Date(e.timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: SHOP_TIME_ZONE })), name(e), statusCell(e.from), statusCell(e.to)]) },
    ],
  };
};

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🚀 THROUGHPUT                                                        ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const throughput: PageBuilder = async (s, r) => {
  const buckets = bucketDayCounts(computeSummaryView(await s.items()).completions, r.start, r.end);
  const stats = summarizeDayBuckets(buckets);
  const change = velocity(stats);
  const top = buckets.filter((b) => b.value > 0).sort((a, b) => b.value - a.value).slice(0, TOP_DAYS_LIMIT);
  return {
    eyebrow: `Items completed · ${r.label}`,
    headline: n(stats.total),
    unit: stats.total === 1 ? "item" : "items",
    big: true,
    notes: [`Across ${plural(stats.daysWithValue, "active day")}`],
    blocks: [
      { kind: "line", title: `Daily completions · ${r.label}`, color: COLOR.green, points: buckets, format: { after: " items" }, empty: "No completion history yet." },
      { kind: "tiles", tiles: [
        { label: "Peak day", value: items(stats.peak), sub: "best single day" },
        { label: "Avg / day", value: items(stats.average.toFixed(1)), sub: `median ${stats.median} items` },
        { label: "7-day velocity", value: items(signed(change, Math.abs(change).toFixed(1))), sub: "vs prior 7d / day", tone: change > ITEM_VELOCITY_STEP ? "good" : change < -ITEM_VELOCITY_STEP ? "bad" : "neutral" },
        { label: "Active streak", value: `${stats.longestStreak} d`, sub: "consecutive days" },
      ] },
      { kind: "table", title: "Top days", count: plural(top.length, "day"), columns: [{ title: "Date" }, { title: "Items completed", right: true }], empty: "No completed items in this range.", rows: top.map((d) => [{ text: dayText(d.date) }, { text: n(d.value) }]) },
    ],
  };
};

const leadTime: PageBuilder = async (s, r) => {
  const stats = computeLeadTimeView(await s.items(), r.start, r.end);
  const days = (value: number) => `${value.toFixed(1)} d`;
  const table = (title: string, rows: LeadTimeRow[]): Block => ({ kind: "table", title, count: plural(rows.length, "group"), columns: [{ title: "Name" }, { title: "Count", right: true }, { title: "Avg days", right: true }, { title: "Median", right: true }], empty: "No data in this range.", rows: rows.map((row) => [{ text: row.key }, { text: n(row.count), sub: `(${stats.count ? Math.round((row.count / stats.count) * PERCENT) : 0}%)` }, { text: days(row.avgDays) }, quiet(days(row.medianDays))]) });
  return {
    eyebrow: `Avg lead time · ${r.label}`,
    headline: stats.avgDays.toFixed(1),
    unit: stats.avgDays === 1 ? "day" : "days",
    big: true,
    notes: [`From ${plural(stats.count, "completed item")}`],
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Median", value: days(stats.medianDays) },
        { label: "P90", value: days(stats.p90Days), sub: "90% under this" },
        { label: "Fastest", value: days(stats.fastestDays), tone: "good" },
        { label: "Slowest", value: days(stats.slowestDays), tone: "bad" },
      ] },
      table("By design", stats.byDesign),
      table("By size", stats.bySize),
    ],
  };
};

const onTime: PageBuilder = async (s, r) => {
  const all = await s.items();
  const days = computeSummaryView(all).onTime;
  const stats = onTimeStatsFromDays(days, r.start, r.end);
  return {
    eyebrow: `On-time rate · ${r.label}`,
    headline: stats.onTimePct === null ? "—" : `${Math.round(stats.onTimePct)}%`,
    tone: onTimeTone(stats.onTimePct),
    big: true,
    notes: [`${stats.onTime} on time of ${stats.total} shipped`],
    blocks: [
      { kind: "line", title: `Weekly on-time % · ${r.label}`, color: COLOR.blue, points: bucketOnTimeDaysByWeek(days, r.start, r.end).map(({ date, value }) => ({ date, value })), format: { after: "%" }, top: PERCENT, empty: "No completion history yet." },
      { kind: "tiles", tiles: [
        { label: "Total shipped", value: items(stats.total), sub: r.label },
        { label: "On time", value: items(stats.onTime), sub: "met due date", tone: "good" },
        { label: "Late", value: items(stats.late), sub: "missed due date", tone: stats.late > 0 ? "bad" : "neutral" },
        { label: "Avg days late", value: `${stats.avgDaysLate.toFixed(1)} d`, sub: "when late", tone: stats.avgDaysLate > 0 ? "bad" : "neutral" },
      ] },
      lateTable("Currently late", "Days late", computeLateView(all).rows, "Nothing is past due. Nice work."),
    ],
  };
};

const activityCalendar: PageBuilder = async (s) => {
  const year = activityYear(computeSummaryView(await s.items()).completions);
  return {
    eyebrow: "Activity calendar · last year",
    headline: `${n(year.buckets.reduce((sum, b) => sum + b.value, 0))} items shipped`,
    blocks: [{ kind: "heat", start: year.start, values: year.buckets.map((b) => b.value), top: year.max }],
  };
};

const dayPatterns: PageBuilder = async (s, r) => {
  const rows = bucketDayCountsByDayOfWeek(computeSummaryView(await s.items()).completions, r.start, r.end);
  const ranked = [...rows].sort((a, b) => b.avg - a.avg);
  const top = ranked[0], bottom = [...rows].sort((a, b) => a.avg - b.avg)[0];
  const most = top?.avg ?? 0;
  return {
    eyebrow: `Day-of-week patterns · ${r.label}`,
    headline: top ? `${top.day} is your best day` : "—",
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Best day", value: top?.day ?? "—", sub: top && `${top.avg.toFixed(1)} items / day`, tone: "good" },
        { label: "Slowest day", value: bottom?.day ?? "—", sub: bottom && `${bottom.avg.toFixed(1)} items / day`, tone: "bad" },
        { label: "Total", value: items(rows.reduce((sum, row) => sum + row.total, 0)), sub: "in range" },
        { label: "Best:Worst", value: top && bottom && bottom.avg > 0 ? `${(top.avg / bottom.avg).toFixed(1)}x` : "—", sub: "ratio" },
      ] },
      { kind: "meters", title: "Avg completions per day-of-week", empty: "—", rows: rows.map((row) => {
        const share = most ? (row.avg / most) * PERCENT : 0;
        return { label: row.day, detail: `${row.avg.toFixed(1)} items / day · ${row.total} total · ${plural(row.activeDays, "occurrence")}`, share, color: share >= PATTERN_STRONG ? COLOR.green : share >= PATTERN_FAIR ? COLOR.amber : COLOR.dim };
      }) },
    ],
  };
};

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 📈 TRENDS                                                            ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const yearOverYear: PageBuilder = async (s, r) => {
  const { completions } = computeSummaryView(await s.items());
  const now = bucketDayCounts(completions, r.start, r.end);
  const then = bucketDayCounts(completions, shiftDayKey(r.start, -YEAR_DAYS), shiftDayKey(r.end, -YEAR_DAYS));
  const a = summarizeDayBuckets(now), b = summarizeDayBuckets(then);
  const delta = a.total - b.total;
  const pct = b.total > 0 ? (delta / b.total) * PERCENT : 0;
  return {
    eyebrow: `Year-over-year · ${r.label}`,
    headline: `${delta > 0 ? "+" : ""}${delta}`,
    unit: "items vs last yr",
    tone: delta > 0 ? "good" : delta < 0 ? "bad" : "neutral",
    big: true,
    notes: [`${a.total} items this period · ${b.total} items same period last year (${pct > 0 ? "+" : ""}${pct.toFixed(0)}%)`],
    blocks: [
      { kind: "tiles", tiles: [
        { label: "This period", value: items(a.total) },
        { label: "Last year", value: items(b.total) },
        { label: "Avg / day now", value: items(a.average.toFixed(1)) },
        { label: "Avg / day then", value: items(b.average.toFixed(1)) },
      ] },
      { kind: "line", title: "This period", color: COLOR.green, points: now, format: { after: " items" }, empty: "Nothing shipped in this period." },
      { kind: "line", title: "Same period last year", color: COLOR.slate, points: now.map((day, i) => ({ date: day.date, value: then[i]?.value ?? null })), format: { after: " items" }, empty: "Nothing shipped in this period." },
    ],
  };
};

const records: PageBuilder = async (s) => {
  const best = computeRecords(computeSummaryView(await s.items()));
  const record = (label: string, value: { count: number } | null, sub?: string) => ({ label, value: value ? items(value.count) : "—", sub, tone: "good" as const });
  return {
    eyebrow: "Records & streaks",
    headline: `${n(best.total)} items shipped lifetime`,
    notes: best.firstShipped ? [`Since ${best.firstShipped}`] : [],
    blocks: [{ kind: "tiles", tiles: [
      record("Best day", best.bestDay, best.bestDay?.date),
      record("Best week", best.bestWeek, best.bestWeek ? `week of ${best.bestWeek.weekStart}` : undefined),
      record("Best month", best.bestMonth, best.bestMonth?.month),
      { label: "Current streak", value: `${best.currentStreak} d`, sub: "consecutive active days", tone: best.currentStreak > 0 ? "good" : "neutral" },
      { label: "Longest streak", value: `${best.longestStreak} d`, sub: "consecutive active days" },
      { label: "Lifetime total", value: items(n(best.total)), sub: "shipped" },
    ] }],
  };
};

const forecast: PageBuilder = async (s) => {
  const view = computeForecastView(await s.items());
  return {
    eyebrow: "Forecast",
    headline: `${view.rows.length} active items`,
    notes: ["Projected completion = avg lead time for that design/size − age so far"],
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Within 7 days", value: items(view.within7), tone: "good" },
        { label: "Within 14 days", value: items(view.within14) },
        { label: "Within 30 days", value: items(view.within30) },
        { label: "Avg lead", value: `${view.overallLead.toFixed(1)} d` },
      ] },
      { kind: "table", title: "Projected completions", count: trimmed(view.rows), columns: [{ title: "Customer" }, { title: "Design" }, { title: "Status" }, { title: "Projected date" }, { title: "Days out", right: true }], empty: "No active items.", rows: view.rows.slice(0, TABLE_LIMIT).map(({ item, remainingDays, projectedDate }) => [name(item), { text: item.design ?? "—" }, statusCell(item.status), quiet(projectedDate), { text: `${remainingDays.toFixed(1)} d` }]) },
    ],
  };
};

const goals: PageBuilder = async (s, r) => {
  const summary = computeSummaryView(await s.items());
  const start = shiftDayKey(r.today, -(GOALS_DAYS - 1));
  const total = sumDayCounts(summary.completions, start, r.today);
  return {
    eyebrow: `Goals · last ${GOALS_DAYS} days`,
    headline: "Set targets, track progress",
    blocks: [{ kind: "goals", goals: [
      { key: "weeklyThroughput", label: "Weekly throughput", unit: "items / week", target: DEFAULT_GOALS.weeklyThroughput, actual: (total / GOALS_DAYS) * DAYS_PER_WEEK },
      { key: "onTimePct", label: "On-time rate", unit: "%", target: DEFAULT_GOALS.onTimePct, actual: onTimeStatsFromDays(summary.onTime, start, r.today).onTimePct },
      { key: "maxLeadDays", label: "Max lead time", unit: "days", target: DEFAULT_GOALS.maxLeadDays, actual: null, hint: "See Lead Time page" },
    ] }],
  };
};

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🎨 CATALOG                                                           ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const mix: PageBuilder = async (s, r) => {
  const view = computeMixView(await s.items(), r.start, r.end);
  const [design, size] = [view.designs[0], view.sizes[0]];
  const cards = (title: string, rows: typeof view.designs, color: string, swatches: boolean): Block => ({ kind: "cards", title, empty: "No data in this range.", cards: rows.map((row) => ({ title: row.key, value: n(row.count), detail: `${Math.round(row.pct)}% of total`, share: row.pct, color, swatch: swatches ? designSwatch(row.key) : undefined })) });
  return {
    eyebrow: `Items created · ${r.label}`,
    headline: n(view.total),
    unit: view.total === 1 ? "item" : "items",
    big: true,
    notes: [`${plural(view.designs.length, "distinct design")} · ${plural(view.sizes.length, "distinct size")}`],
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Total items", value: n(view.total), sub: r.label },
        { label: "Distinct designs", value: n(view.designs.length) },
        { label: "Top design", value: design?.key ?? "—", sub: design && items(design.count) },
        { label: "Top size", value: size?.key ?? "—", sub: size && items(size.count) },
      ] },
      cards("By design", view.designs, COLOR.violet, true),
      cards("By size", view.sizes, COLOR.amber, false),
    ],
  };
};

const trending: PageBuilder = async (s, r) => {
  const view = computeTrendingView(await s.items(), r.today, r.days);
  const table = (title: string, rows: TrendRow[], tone: Tone): Block => ({ kind: "table", title, count: plural(rows.length, "design"), columns: [{ title: "Design" }, { title: "Prior items", right: true }, { title: "Recent items", right: true }, { title: "Δ items", right: true }], empty: "None.", rows: rows.map((row) => [{ text: row.design, swatch: designSwatch(row.design) }, quiet(n(row.prior)), { text: n(row.recent) }, { text: `${row.delta > 0 ? "+" : ""}${row.delta}`, tone }]) });
  const best = view.rising[0];
  return {
    eyebrow: `Trending designs · ${r.days}d vs prior ${r.days}d`,
    headline: best ? `${best.design} +${best.delta} items` : "—",
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Rising", value: n(view.rising.length), tone: "good" },
        { label: "Falling", value: n(view.falling.length), tone: "bad" },
        { label: "Went silent", value: n(view.dying.length), sub: `had orders prior ${r.days}d, none recent`, tone: view.dying.length > 0 ? "bad" : "neutral" },
      ] },
      table("Rising", view.rising, "good"),
      table("Falling", view.falling, "bad"),
      table("Went silent", view.dying, "bad"),
    ],
  };
};

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🚚 SHIPPING                                                          ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const shipping: PageBuilder = async (s, r) => {
  const { buckets, summary, serviceRows } = computeShippingView(await s.items(), r.start, r.end);
  return {
    eyebrow: `Shipping spend · ${r.label}`,
    headline: dollars(summary.total),
    big: true,
    notes: [`${plural(summary.count, "shipment")} · avg ${dollars(summary.avgPerShipment, 2)} ea`],
    blocks: [
      { kind: "line", title: "Daily spend", color: COLOR.pink, points: buckets.map((b) => ({ date: b.date, value: b.cost })), format: { before: "$" }, empty: "No shipments in this range." },
      { kind: "tiles", tiles: [
        { label: "Total spend", value: dollars(summary.total) },
        { label: "Avg / shipment", value: dollars(summary.avgPerShipment, 2) },
        { label: "Peak day", value: dollars(summary.peakDayCost), sub: "spend" },
      ] },
      { kind: "table", title: "By service level", columns: [{ title: "Service" }, { title: "Count", right: true }, { title: "Total cost", right: true }, { title: "Avg / shipment", right: true }], empty: "No shipments in this range.", rows: serviceRows.map((row) => [{ text: row.service }, { text: n(row.count) }, { text: dollars(row.cost) }, quiet(dollars(row.cost / row.count, 2))]) },
    ],
  };
};

const delivery: PageBuilder = async (s) => {
  const [all, trackers] = await Promise.all([s.items(), s.trackers()]);
  const view = computeDeliveryView(all, trackers);
  const days = (value: number) => `${value.toFixed(1)} d`;
  return {
    eyebrow: "Delivery speed",
    headline: `${view.avg.toFixed(1)} days avg`,
    notes: [`Purchase → delivered, across ${plural(view.count, "delivered shipment")}`],
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Avg transit", value: days(view.avg) },
        { label: "Median", value: days(view.median) },
        { label: "Fastest", value: days(view.fastest), tone: "good" },
        { label: "Slowest", value: days(view.slowest), tone: "bad" },
      ] },
      { kind: "table", title: "By service level", columns: [{ title: "Service" }, { title: "Count", right: true }, { title: "Avg days", right: true }], empty: "No delivered shipments yet.", rows: view.byService.map((row) => [{ text: row.service }, { text: n(row.count) }, { text: days(row.avg) }]) },
      { kind: "table", title: "Recent shipments", columns: [{ title: "Customer" }, { title: "Service" }, { title: "Purchased" }, { title: "Transit days", right: true }], empty: "No delivered shipments yet.", rows: view.recent.map((row) => [{ text: row.customerName || "—" }, quiet(row.serviceType ?? "—"), quiet(new Date(row.purchasedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: SHOP_TIME_ZONE })), { text: days(row.transitDays), tone: row.transitDays <= TRANSIT_FAST_DAYS ? "good" : row.transitDays > TRANSIT_SLOW_DAYS ? "bad" : "neutral" }]) },
    ],
  };
};

const map: PageBuilder = async (s) => {
  const view = computeMapView(await s.items());
  return {
    eyebrow: "Geographic distribution",
    headline: `${view.distinctStates} states`,
    blocks: [
      { kind: "tiles", tiles: [
        { label: "Top state", value: view.top?.state ?? "—", sub: view.top && `${view.top.count} shipments` },
        { label: "Total shipments", value: n(view.totalShipped), sub: "all time" },
        { label: "Distinct states", value: n(view.distinctStates) },
      ] },
      { kind: "map", states: view.stateRows.map((row) => ({ state: row.state.toUpperCase(), count: row.count, detail: `${plural(row.count, "shipment")} · ${row.pct.toFixed(1)}%` })) },
      { kind: "cards", title: "By state", empty: "No shipping data.", cards: view.stateRows.map((row) => ({ title: row.state, value: n(row.count), unit: "items", detail: `${row.pct.toFixed(1)}%`, share: row.pct, color: COLOR.sky })) },
    ],
  };
};

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🗂️ REGISTRY                                                          ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const ranged = (build: PageBuilder, ranges: readonly RangeOption[] = RANGE_OPTIONS, initial: string = DEFAULT_RANGE): PageEntry => ({ ranges, initial, build });

export const STATS_PAGES: Record<string, PageEntry> = {
  overview: ranged(overview),
  today: { build: today },
  glued: ranged(glued, GLUED_RANGES, "7d"),
  health: { build: health },
  debt: ranged(debt),
  backlog: ranged(backlog),
  wip: { build: wip },
  bottlenecks: { build: bottlenecks },
  anomalies: ranged(anomalies),
  quality: { build: quality },
  throughput: ranged(throughput),
  "lead-time": ranged(leadTime),
  "on-time": ranged(onTime),
  calendar: { build: activityCalendar },
  "day-patterns": ranged(dayPatterns),
  "year-over-year": ranged(yearOverYear, YEAR_RANGES),
  records: { build: records },
  forecast: { build: forecast },
  goals: { build: goals },
  mix: ranged(mix),
  trending: ranged(trending, TREND_WINDOWS),
  shipping: ranged(shipping),
  delivery: { build: delivery },
  map: { build: map },
};

export class UnknownRangeError extends Error {}

// Builds one page. Without a range it opens on the page's usual window.
export async function buildStatsPage(key: string, sources: PageSources, range?: string | null, todayKey: string = laDayKey()): Promise<StatsPage | null> {
  const entry = Object.hasOwn(STATS_PAGES, key) ? STATS_PAGES[key] : undefined;
  if (!entry) return null;
  const options = entry.ranges ?? [];
  const value = (entry.ranges && range) || entry.initial || "";
  if (entry.ranges && !options.some((o) => o.key === value)) throw new UnknownRangeError("Unknown range");
  const window = entry.ranges ? resolveRangeKey(value, options, todayKey) : { start: todayKey, end: todayKey, days: 1, label: "" };
  const pick = { value, options: options.map(({ key: id, label, group }) => ({ key: id, label, ...(group ? { group } : {}) })) };
  const page = await entry.build(sources, { ...window, days: dayDiffKeys(window.start, window.end) + 1, today: todayKey, pick });
  return entry.ranges ? { ...page, choices: pick } : page;
}
