// The numbers behind the Stats section: its pages, their parts and the math the charts need. The same rules as the Mac app (Stats.swift, StatsDesk.swift).
import { board } from "./board.ts";
import { days } from "./days.ts";
import { Model } from "./model.ts";
import { send } from "./native.ts";
import { atSignOut, nav } from "./nav.ts";
import type { Order } from "./orders.ts";
import { store } from "./store.ts";

/** The pages in the Stats list, grouped and named the way the website groups them. */
export const GROUPS: { name: string; color: number; pages: [id: string, name: string][] }[] = [
  { name: "Snapshot", color: 0xe879f9, pages: [["overview", "Overview"], ["health", "Health"], ["today", "Today"], ["weekly", "Weekly Report"], ["glued", "Glued"]] },
  { name: "Operations", color: 0xfbbf24, pages: [["debt", "Time Debt"], ["backlog", "Backlog"], ["wip", "WIP & Aging"], ["bottlenecks", "Bottlenecks"], ["anomalies", "Anomalies"], ["quality", "Quality"], ["activity", "Activity Feed"]] },
  { name: "Throughput", color: 0x34d399, pages: [["throughput", "Throughput"], ["lead-time", "Lead Time"], ["on-time", "On-Time"], ["calendar", "Activity Calendar"], ["day-patterns", "Day Patterns"]] },
  { name: "Trends", color: 0xa78bfa, pages: [["year-over-year", "Year-over-Year"], ["records", "Records"], ["forecast", "Forecast"], ["goals", "Goals"]] },
  { name: "Catalog", color: 0xfb7185, pages: [["mix", "Mix"], ["trending", "Trending Designs"]] },
  { name: "Shipping", color: 0xfb923c, pages: [["shipping", "Shipping Spend"], ["delivery", "Delivery Speed"], ["map", "Map"]] },
];
export const nameOf = (page: string) => GROUPS.flatMap((group) => group.pages).find(([id]) => id === page)?.[1];
/** Pages the app fills itself. */
export const OWN = new Set(["activity", "weekly"]);
const FIRST = "overview";

export type Format = { before?: string | null; after?: string | null; short?: boolean | null };
export type Tile = { label: string; value: string; sub?: string | null; tone?: string | null; open?: string | null };
export type Series = { key: string; label: string; color: string; values: (number | null)[]; format: Format };
export type Bar = { label: string; detail: string; value: number; line?: number | null };
export type Meter = { label: string; detail: string; color: string; share: number; tinted?: boolean | null };
export type Card = { title: string; value: string; color: string; unit?: string | null; detail?: string | null; share?: number | null; swatch?: string[] | null };
export type Cell = { text: string; sub?: string | null; tone?: string | null; color?: string | null; status?: boolean | null; quiet?: boolean | null; swatch?: string[] | null };
export type Part = { label: string; color: string; earned: number; weight: number };
export type Grade = { label: string; earned: string; weight: string; tone: string; actual: string; target: string; hint: string; share: number };
export type Place = { state: string; detail: string; count: number };
export type Goal = { key: string; label: string; unit: string; target: number; actual?: number | null; hint?: string | null };
export type Line = { title: string; color: string; points: { date: string; value: number | null }[]; format: Format; top?: number | null; empty: string };
export type Bars = { title: string; color: string; empty: string; bars: Bar[]; lineColor?: string | null; barName?: string | null; lineName?: string | null };
export type Table = { title: string; count?: string | null; columns: { title: string; right?: boolean | null }[]; rows: Cell[][]; empty: string };
export type Report = { title: string; badge?: string | null; tone: string; text: string; tiles: Tile[]; notes: string[] };
/** A page's parts. One with a kind not listed here came from a newer server, and is left out. */
export type Block = { kind: "tiles"; tiles: Tile[] } | { kind: "line" } & Line | { kind: "combined"; title: string; dates: string[]; series: Series[] } | { kind: "bars" } & Bars
  | { kind: "meters"; title: string; rows: Meter[]; empty: string } | { kind: "cards"; title: string; cards: Card[]; empty: string } | { kind: "table" } & Table
  | { kind: "parts"; parts: Part[]; lost: number } | { kind: "grades"; grades: Grade[] } | { kind: "heat"; start: string; values: number[]; top: number } | { kind: "map"; states: Place[] } | { kind: "goals"; goals: Goal[] }
  | { kind: "report" } & Report | { kind: "text"; title?: string | null; lines: string[]; quiet?: boolean | null };
export type Choices = { value: string; options: { key: string; label: string; group?: string | null }[] };
export type StatsPage = { eyebrow: string; headline: string; unit?: string | null; tone?: string | null; big?: boolean | null; notes?: string[] | null; choices?: Choices | null; blocks: Block[] };

const THOUSAND = 1000;
export const whole = (value: number) => Math.round(value).toLocaleString("en-US");
export const formatted = ({ before, after, short }: Format, value: number) => `${before ?? ""}${short && Math.round(value) >= THOUSAND ? `${(Math.round(value) / THOUSAND).toFixed(1)}k` : whole(value)}${after ?? ""}`;

/** Runs of days with a value, so a gap in the data stays a gap in the line. */
export function runsOf(values: (number | null)[]) {
  const runs: { index: number; value: number }[][] = [];
  let open = false;
  values.forEach((value, index) => { if (value === null || value === undefined) { open = false; return; } if (!open) runs.push([]); open = true; runs[runs.length - 1].push({ index, value }); });
  return runs;
}
const ROUND = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10], TICKS = 5;
/** A round number at or above the highest value. */
export function ceilingOf(values: number[]) {
  const most = Math.max(0, ...values);
  if (!most) return 1;
  const step = 10 ** Math.floor(Math.log10(most));
  return ROUND.map((one) => one * step).find((one) => one >= most) ?? most;
}
const stride = (end: number, step: number) => Array.from({ length: Math.floor(end / step) + 1 }, (_, at) => at * step);
/** Whole numbers up the side of a chart, never the same one twice. */
export const ticksOf = (top: number) => stride(top, Math.ceil(Math.max(1, ceilingOf([top / TICKS]))));
/** A few evenly spaced places along the bottom of a chart. */
export const marksOf = (count: number, wanted: number) => (count > 1 && wanted > 1 ? stride(count - 1, Math.max(1, Math.ceil((count - 1) / (wanted - 1)))) : count > 0 ? [0] : []);
/** How far along a goal is, from 0 to 1, and whether it's met. */
export const progressOf = (actual: number | null | undefined, target: number) => (actual === null || actual === undefined ? { share: 0, met: false } : { share: target > 0 ? Math.min(1, Math.max(0, actual / target)) : 1, met: actual >= target });
const WEEK = 7, TUESDAY = 3;
/** The last full week that ended on a Tuesday, as the weekly report counts it. */
export function reportWeek(today: string) {
  const since = (days.weekday(today) - TUESDAY + WEEK) % WEEK, end = days.shift(today, -(since || WEEK));
  return { start: days.shift(end, 1 - WEEK), end };
}

const ALL = "/api/stats/pages", TIMING = { idleMs: 600_000, openMs: 60_000 };
/** Every stats page, loaded before it's opened and kept in memory only. */
class StatsDesk extends Model {
  page = FIRST;
  /** Page and range, as "debt|90d". A page's usual range is kept under its plain name. */
  pages: Record<string, StatsPage> = {};
  ranges: Record<string, string> = {};
  failed = new Set<string>();
  /** When orders last changed. The server's kept numbers are out of date from then. */
  changedAt = 0;
  private checked = 0;
  private looked: Record<string, number> = {};
  private refreshed: Record<string, number> = {};
  private seen: Order[] | null = null;
  private visit = 0;
  get allowed() { return !!store.viewer && store.can("stats"); }
  get key() { return this.keyOf(this.page); }
  private keyOf(page: string) { return this.ranges[page] ? `${page}|${this.ranges[page]}` : page; }
  private fresh(key: string): Record<string, string> { return this.changedAt > (this.refreshed[key] ?? 0) ? { fresh: "1" } : {}; }
  /** What to show now. While a new range loads, the last one stays up. */
  shown(page: string): StatsPage | undefined { return this.pages[this.keyOf(page)] ?? this.pages[page]; }
  waiting(page: string) { const key = this.keyOf(page); return !this.pages[key] && !this.failed.has(key); }

  /** Shows the page of an address such as "/stats/health". */
  follows(path: string) {
    const name = path.replace("/stats", "").replace(/^\/+|\/+$/g, ""), next = nameOf(name) ? name : FIRST;
    if (next === this.page) return;
    // A page opens on its usual range each time, as on the website.
    delete this.ranges[next];
    this.page = next;
    this.changed();
    void this.refresh();
  }
  pick(range: string) { this.ranges[this.page] = range; this.changed(); void this.load(this.page); }

  /** Keeps every page ready, and the open one current. */
  follow() {
    if (!this.allowed) return;
    const now = board.orders;
    if (this.seen && this.seen !== now) { this.changedAt = Date.now(); this.looked = {}; this.changed(); }
    this.seen = now;
    if (Date.now() - this.checked >= TIMING.idleMs) void this.loadAll();
    else if (nav.page === "dashboard" && nav.section === "Stats") void this.refresh();
  }
  async refresh() { if (!OWN.has(this.page) && Date.now() - (this.looked[this.key] ?? 0) >= TIMING.openMs) await this.load(this.page); }
  private async loadAll() {
    const visit = this.visit, asked = this.checked = Date.now(), { ok, data } = await send<{ pages: Record<string, StatsPage> }>(ALL, { query: this.fresh("all") });
    if (visit !== this.visit) return;
    if (!ok || !data?.pages) { this.checked = 0; return; }
    this.refreshed.all = asked;
    for (const [name, page] of Object.entries(data.pages)) { this.looked[name] = Date.now(); this.failed.delete(name); this.pages[name] = page; }
    this.changed();
  }
  async load(page: string) {
    if (!this.allowed || OWN.has(page)) return;
    const key = this.keyOf(page), visit = this.visit, asked = this.looked[key] = Date.now();
    const { status, data } = await send<StatsPage>(`${ALL}/${page}`, { query: { ...this.fresh(key), ...(this.ranges[page] ? { range: this.ranges[page] } : {}) } });
    if (visit !== this.visit) return;
    if (status === 200 && Array.isArray(data?.blocks)) { this.refreshed[key] = asked; this.failed.delete(key); this.pages[key] = data; } else { delete this.looked[key]; this.failed.add(key); }
    this.changed();
  }
  clear() { this.visit++; Object.assign(this, { page: FIRST, pages: {}, ranges: {}, failed: new Set(), checked: 0, looked: {}, seen: null, changedAt: 0, refreshed: {} }); this.changed(); }
}
export const statsDesk = new StatsDesk();
nav.subscribe(() => statsDesk.follows(nav.stats));
board.follow(() => statsDesk.follow());
atSignOut(() => statsDesk.clear());
/** Opens one of the pages in the list, or the planner. */
export const openStats = (page: string) => (page === "planner" ? nav.open("Planner") : nav.open("Stats", { path: page === FIRST ? "/stats" : `/stats/${page}` }));

/** One line of the activity feed. */
export type Activity = { _id: string; type: string; timestamp: number; changes?: { field?: string; oldValue?: unknown; newValue?: unknown }[] | null; metadata?: { customerName?: string | null; design?: string | null; size?: string | null } | null };
const wordOf = (value: unknown) => (typeof value === "string" ? value || "—" : typeof value === "number" ? value.toLocaleString("en-US") : typeof value === "boolean" ? (value ? "yes" : "no") : "—");
export const detailOf = (one: Activity) => (one.changes ?? []).map((change) => `${change.field ?? ""}: ${wordOf(change.oldValue)} → ${wordOf(change.newValue)}`).join(" · ");
