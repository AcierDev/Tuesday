// The production planner. The dashboard's server keeps the plan and runs Auto-plan. The same steps as the Mac app (Planner.swift).
import { board } from "./board.ts";
import { days } from "./days.ts";
import { Model, saved } from "./model.ts";
import { send } from "./native.ts";
import { atSignOut, nav } from "./nav.ts";
import { averagePace, dueKey, ORDER_FIELDS, panel, stageOf, type Order, type PaceDay } from "./orders.ts";
import { printHtml } from "./print.ts";
import { store } from "./store.ts";

export type PlanEntry = { id: string; done?: boolean | null; pinned?: boolean | null };
/** One week on the planner. Weeks run Saturday to Friday and are named by the Sunday inside them. */
export type PlanWeek = { weekKey: string; schedule: Record<string, PlanEntry[]>; version?: number | null };
export const WORKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
export const EVERY_DAY = ["Sunday", ...WORKDAYS, "Saturday"];

export const emptyWeek = (weekKey: string): PlanWeek => ({ weekKey, schedule: Object.fromEntries(EVERY_DAY.map((day) => [day, []])) });
/** Saturday already belongs to the next week. */
export function weekKeyOf(day: string) { const next = days.shift(day, 1); return days.shift(next, 1 - days.weekday(next)); }
export const dateOf = (weekKey: string, day: string) => days.shift(weekKey, Math.max(0, EVERY_DAY.indexOf(day)));
export const idsOf = (week: PlanWeek) => EVERY_DAY.flatMap((day) => (week.schedule[day] ?? []).map((one) => one.id));
export const dayOfOrder = (week: PlanWeek, id: string) => EVERY_DAY.find((day) => week.schedule[day]?.some((one) => one.id === id));
/** What a column shows. Weekend work shows in Monday's. */
export const columnOf = ({ schedule }: PlanWeek, day: string) => (day === "Monday" ? [...(schedule.Sunday ?? []), ...(schedule.Monday ?? []), ...(schedule.Saturday ?? [])] : schedule[day] ?? []);
/** The orders planned for one calendar day. */
export function plannedOn(weeks: PlanWeek[], date: string): Set<string> {
  const key = weekKeyOf(date);
  return new Set((weeks.find((one) => one.weekKey === key)?.schedule[EVERY_DAY[days.weekday(date) - 1]] ?? []).map((one) => one.id));
}

const withDay = (week: PlanWeek, day: string, list: PlanEntry[]): PlanWeek => ({ ...week, schedule: { ...week.schedule, [day]: list } });
export function without(week: PlanWeek, id: string) { const day = dayOfOrder(week, id); return day ? withDay(week, day, week.schedule[day].filter((one) => one.id !== id)) : week; }
/** Puts an order on a day, before or after the order it was dropped on. Pinned orders keep their places at the top. */
export function moved(week: PlanWeek, id: string, day: string, target?: string, after = false): PlanWeek {
  if (target === id) return week;
  const before = dayOfOrder(week, id), list = [...(week.schedule[day] ?? [])], firstFree = list.findIndex((one) => !one.pinned), over = target ? list.findIndex((one) => one.id === target) : -1;
  // Within a day the order takes the place of the one it was dropped on, as on the website.
  if (before === day) {
    const from = list.findIndex((one) => one.id === id), at = !target ? list.length - 1 : over < 0 ? from : list[over].pinned ? (firstFree < 0 ? from : firstFree) : over;
    list.splice(at, 0, ...list.splice(from, 1));
    return withDay(week, day, list);
  }
  const entry = before ? week.schedule[before].find((one) => one.id === id)! : { id, done: false };
  const at = over < 0 ? list.length : list[over].pinned ? (firstFree < 0 ? list.length : firstFree) : over + (after ? 1 : 0);
  list.splice(at, 0, entry);
  return withDay(without(week, id), day, list);
}
export function pinToggled(week: PlanWeek, id: string) { const day = dayOfOrder(week, id); return day ? withDay(week, day, week.schedule[day].map((one) => (one.id === id ? { ...one, pinned: !one.pinned } : one))) : week; }

/** How many squares the piece takes. Named sizes count as none. */
export const squaresOf = (order: Order) => { const size = panel(order.size ?? ""); return size ? size.width * size.height : 0; };
/** Unfinished, not paused, with a real size. */
const plannable = (order: Order) => !order.deleted && !order.onHold && ["New", "On Deck"].includes(stageOf(order) ?? "") && squaresOf(order) > 0;
/** Glued up already, so its day is history. */
export const gluedUp = (order: Order) => ["Packaging", "At The Door", "Done"].includes(stageOf(order) ?? "");

const PLAN = { fallbackCapacity: 1000, step: 50, historyWeeks: 26 };
export type PastWeek = { id: string; perDay: number; total: number; days: number };
export function historyOf(list: PaceDay[], thisWeek: string): PastWeek[] {
  const made = new Map<string, number>();
  for (const one of list) made.set(one.date, (made.get(one.date) ?? 0) + one.value);
  return Array.from({ length: PLAN.historyWeeks }, (_, back) => {
    const id = days.shift(thisWeek, -7 * back), values = [-1, 0, 1, 2, 3, 4, 5].map((day) => made.get(days.shift(id, day)) ?? 0).filter((one) => one > 0), total = values.reduce((sum, one) => sum + one, 0);
    return { id, perDay: values.length ? Math.round(total / values.length) : 0, total: Math.trunc(total), days: values.length };
  });
}

const PATHS = { weeks: "/api/weekly-schedules", excluded: "/api/production-planning/excluded-items", auto: "/api/production-planning/auto-plan" };
const TIMING = { openMs: 20_000, idleMs: 120_000, paceMs: 300_000, flashMs: 2_000, nightHour: 20 }, MAX_UNDO = 50, HISTORY_DAYS = PLAN.historyWeeks * 7 + 14;
const AUTO_KEY = "planner.autoDays", DEFAULT_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday"];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

class PlannerDesk extends Model {
  weeks: PlanWeek[] | null = null;
  excluded = new Set<string>();
  pace: PaceDay[] = [];
  /** Null until the glue history has been asked for. */
  paceLoaded: boolean | null = null;
  /** Finished orders the board doesn't carry. */
  private others: Record<string, Order> = {};
  failed = false;
  planning = false;
  placed = new Set<string>();
  printing = false;
  notice = "";
  weekKey = weekKeyOf(days.today());
  /** The weekdays Auto-plan may fill. */
  autoDays = new Set(saved.read<string[]>(AUTO_KEY, DEFAULT_DAYS));
  /** Each step holds the weeks it changed, as they were. Auto-plan changes two at once. */
  private history: PlanWeek[][] = [];
  private undone: PlanWeek[][] = [];
  private checked = 0;
  private paceChecked = 0;
  private loading = false;
  /** Counts edits, so an answer that started before one never replaces it. */
  private edits = 0;
  /** Goes up when a save fails, so edits built on it are dropped. */
  private epoch = 0;
  private visit = 0;
  private line: Promise<void> = Promise.resolve();
  private armed = "";

  get allowed() { return !!store.viewer && store.can("planner"); }
  get thisWeek() { return weekKeyOf(days.today()); }
  get nextWeek() { return days.shift(this.thisWeek, 7); }
  get past() { return this.weekKey < this.thisWeek; }
  get week() { return this.kept(this.weekKey); }
  private kept(key: string) { return this.weeks?.find((one) => one.weekKey === key) ?? emptyWeek(key); }
  /** The day's target: what the shop has been making, rounded up. */
  get capacity() { const pace = averagePace(this.pace, days.today()); return pace > 0 ? Math.ceil(pace / PLAN.step) * PLAN.step : PLAN.fallbackCapacity; }
  get canUndo() { return !!this.history.length; }
  get canRedo() { return !!this.undone.length; }
  order(id: string) { return board.order(id) ?? this.others[id]; }
  get unscheduled() {
    const placed = new Set((this.weeks ?? []).flatMap(idsOf)), rank = (order: Order) => (dueKey(order) ? [dueKey(order), 0] as const : ["9999", -squaresOf(order)] as const);
    return board.orders.filter((order) => plannable(order) && !placed.has(order.id)).sort((a, b) => { const [day, size] = rank(a), [other, area] = rank(b); return day === other ? size - area : day < other ? -1 : 1; });
  }
  say(notice: string) { this.notice = notice; this.changed(); }

  /** Runs after each board check, so the planner is ready before it is opened. */
  follow() {
    this.nightly();
    if (Date.now() - this.checked >= (nav.page === "dashboard" && nav.section === "Planner" ? TIMING.openMs : TIMING.idleMs)) void this.load();
  }
  async load() {
    if (!this.allowed || this.loading) return;
    this.loading = true;
    try { await this.fetch(); } finally { this.loading = false; this.changed(); }
  }
  private async fetch() {
    const turn = this.edits, { visit } = this, first = !this.weeks;
    this.checked = Date.now();
    // Unfinished work from past days goes back to Unscheduled, as on the website.
    await send(`${PATHS.weeks}/reconcile-overdue`, { method: "POST" });
    const { status, data } = await send<PlanWeek[]>(PATHS.weeks);
    if (visit !== this.visit) return;
    this.failed = status !== 200 || !Array.isArray(data);
    if (this.failed) return;
    if (turn === this.edits && !same(data, this.weeks)) this.weeks = data;
    this.changed();
    const skipped = await send<{ itemIds: string[] }>(PATHS.excluded);
    if (visit !== this.visit) return;
    if (skipped.status === 200 && skipped.data?.itemIds) this.excluded = new Set(skipped.data.itemIds);
    await this.loadOthers();
    if (visit !== this.visit || (!first && Date.now() - this.paceChecked < TIMING.paceMs)) return;
    const today = days.today(), made = await send<{ buckets: PaceDay[] }>("/api/stats/glued", { query: { start: days.shift(today, -HISTORY_DAYS), end: today } });
    if (visit !== this.visit) return;
    if (made.status === 200 && made.data?.buckets) { this.pace = made.data.buckets; this.paceLoaded = true; this.paceChecked = Date.now(); } else this.paceLoaded ??= false;
  }
  select(key: string) {
    if (key === this.weekKey) return;
    this.weekKey = key; this.history = []; this.undone = [];
    this.changed();
    void this.loadOthers();
  }
  /** Orders on the visible weeks that the board doesn't have, which are finished ones. */
  private async loadOthers() {
    const shown = new Set([this.thisWeek, this.nextWeek, this.weekKey]), ids = [...new Set((this.weeks ?? []).filter((one) => shown.has(one.weekKey)).flatMap(idsOf))].filter((id) => !this.order(id)).sort();
    if (!ids.length) return;
    const { visit } = this, { status, data } = await send<Order[]>("/api/items", { query: { ids: ids.join(","), fields: ORDER_FIELDS, includeDone: "true" } });
    if (status !== 200 || visit !== this.visit || !Array.isArray(data)) return;
    this.others = { ...this.others, ...Object.fromEntries(data.map((one) => [one.id, one])) };
    this.changed();
  }

  // MARK: Changes

  /** Shows the change at once, then saves it. Saves for the plan go one at a time. */
  edit(change: (week: PlanWeek) => PlanWeek) {
    const before = this.week, next = change(before);
    if (same(next, before)) return;
    this.remember([before]);
    this.save(next, before);
  }
  undo() { this.step(this.history, this.undone); }
  redo() { this.step(this.undone, this.history); }
  private remember(weeks: PlanWeek[]) { this.history = [...this.history, weeks].slice(-MAX_UNDO); this.undone = []; }
  private step(from: PlanWeek[][], to: PlanWeek[][]) {
    const last = from.pop();
    if (!last) return;
    const now = last.map((one) => this.kept(one.weekKey));
    to.push(now);
    last.forEach((old, at) => { if (!same(old.schedule, now[at].schedule)) this.save({ ...now[at], schedule: old.schedule }, now[at]); });
    this.changed();
  }
  private save(next: PlanWeek, before: PlanWeek) {
    const version = before.version ?? 0, { epoch } = this;
    this.edits++;
    this.place({ ...next, version: version + 1 });
    this.say("");
    this.line = this.line.then(async () => {
      if (epoch !== this.epoch) return;
      const { status, data } = await send<{ current?: PlanWeek }>(PATHS.weeks, { method: "PATCH", json: { ...next, version } });
      this.edits++;
      if (status === 200 || epoch !== this.epoch) return;
      this.epoch++; this.history = []; this.undone = [];
      const current = status === 409 ? data?.current : undefined;
      this.place(current ?? before);
      this.say(current ? "Someone else just changed this week. Here’s the latest plan." : "Couldn’t save the plan. Check your connection and try again.");
      this.checked = 0;
      await this.load();
    });
  }
  private place(next: PlanWeek) { const all = this.weeks ?? []; this.weeks = all.some((one) => one.weekKey === next.weekKey) ? all.map((one) => (one.weekKey === next.weekKey ? next : one)) : [...all, next]; }

  /** Keeps an unscheduled order out of Auto-plan, or lets it back in. */
  async exclude(id: string, on: boolean) {
    const mark = (yes: boolean) => { const next = new Set(this.excluded); if (yes) next.add(id); else next.delete(id); this.excluded = next; this.changed(); };
    mark(on);
    if ((await send(PATHS.excluded, { method: "POST", json: { itemId: id, excluded: on } })).status !== 200) { mark(!on); this.say("Couldn’t save that pin. Try again."); }
  }
  toggleAuto(day: string) {
    const next = new Set(this.autoDays);
    if (!next.delete(day)) next.add(day);
    this.autoDays = next;
    saved.write(AUTO_KEY, [...next].sort());
    this.changed();
  }
  async autoPlan(nightly = false) {
    if (!this.allowed || this.planning) return;
    this.planning = true; this.changed();
    await this.line;
    const keys = [this.thisWeek, this.nextWeek], before = keys.map((key) => this.kept(key)), { visit } = this, ask = () => send<{ placed: string[] }>(PATHS.auto, { method: "POST", json: { trigger: nightly ? "nightly" : "manual", days: [...this.autoDays].sort(), capacity: this.capacity } });
    let reply = await ask();
    // Someone saved the week at that moment. The plan is worked out again from their version.
    if (reply.status === 409) reply = await ask();
    if (visit !== this.visit) return;
    this.edits++;
    this.loading = false;
    await this.load();
    this.planning = false;
    const done = reply.status === 200 && Array.isArray(reply.data?.placed) ? reply.data.placed : null;
    if (!done) { if (!nightly) this.notice = "Auto-plan didn’t finish. Try again."; return this.changed(); }
    // The plan it worked from is what Undo puts back. A nightly run is not undone.
    if (nightly) { this.history = []; this.undone = []; } else if (before.some((one) => !same(one.schedule, this.kept(one.weekKey).schedule))) this.remember(before);
    this.placed = new Set(done); this.changed();
    setTimeout(() => { this.placed = new Set(); this.changed(); }, TIMING.flashMs);
  }
  /** At 8 PM work that wasn't glued moves on to tomorrow. It runs once for everyone, and only where the app was already open. */
  private nightly() {
    if (!this.allowed || !this.weeks) return;
    const today = days.today();
    if (days.hour() < TIMING.nightHour) { this.armed = today; return; }
    if (this.armed !== today) return;
    this.armed = "";
    void send<{ claimed: boolean }>("/api/production-planning/nightly-auto-plan", { method: "POST" }).then(({ status, data }) => { if (status === 200 && data?.claimed === true) void this.autoPlan(true); });
  }
  /** Prints a 4×6 label with the squares to paint in each color. */
  async paint(day: string, ids: string[]) {
    if (this.printing) return;
    this.printing = true; this.changed();
    try {
      const { status, text } = await window.everwood.request("/api/production-planning/paint-label", "POST", JSON.stringify({ date: dateOf(this.weekKey, day), ids }));
      if (status === 200 && text) await printHtml(text); else this.notice = "Couldn’t make the paint label. Try again.";
    } catch { this.notice = "Couldn’t make the paint label. Try again."; }
    this.printing = false; this.changed();
  }
  clear() {
    this.visit++; this.epoch++; this.edits++;
    this.line = Promise.resolve(); this.others = {}; this.history = []; this.undone = []; this.checked = 0; this.paceChecked = 0; this.armed = ""; this.loading = false;
    Object.assign(this, { weeks: null, excluded: new Set(), pace: [], paceLoaded: null, failed: false, planning: false, printing: false, notice: "", placed: new Set(), weekKey: this.thisWeek });
    this.changed();
  }
}
export const plannerDesk = new PlannerDesk();
board.follow(() => plannerDesk.follow());
atSignOut(() => plannerDesk.clear());
