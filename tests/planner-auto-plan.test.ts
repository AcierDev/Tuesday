import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, format } from "date-fns";
import { emptyWeekSchedule, type VersionedWeeklySchedule } from "../app/api/weekly-schedules/version";
import { dayKeyToLocalDate, planWeekStart } from "../components/production-planning/planner-dates";
import { laDayKey } from "../lib/debt-metrics";
import { PlanChangedError, planWeeks, readAutoPlanRequest, type PlannerStore } from "../lib/planner-auto-plan";
import { paintLabelHtml } from "../lib/planner-paint-label";
import { ItemStatus, type Item } from "../typings/types";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const thisWeek = planWeekStart(dayKeyToLocalDate(laDayKey()));
const nextKey = format(addDays(thisWeek, 7), "yyyy-MM-dd");
const order = (id: string, more: Partial<Item> = {}) =>
  ({ id, customerName: id, design: "Tidal", size: "20 x 10", status: ItemStatus.OnDeck, visible: true, deleted: false, dueDate: format(addDays(thisWeek, 20), "yyyy-MM-dd"), ...more }) as Item;

function store(items: Item[], weeks: VersionedWeeklySchedule[], excluded: string[] = [], conflict = false) {
  const saved = new Map(weeks.map((week) => [week.weekKey, week]));
  const fake: PlannerStore = {
    weeks: async () => [...saved.values()],
    openOrders: async () => items.filter((item) => item.status !== ItemStatus.Done),
    ordersById: async (ids) => items.filter((item) => ids.includes(item.id)),
    excluded: async () => excluded,
    createWeek: async (weekKey) => { saved.set(weekKey, { weekKey, schedule: emptyWeekSchedule(), version: 0 }); },
    saveWeek: async (week, base) => { if (conflict) return false; saved.set(week.weekKey, { ...week, version: base + 1 }); return true; },
  };
  return { fake, saved };
}
const request = (more = {}) => readAutoPlanRequest({ trigger: "manual", days: WEEKDAYS, capacity: 400, ...more })!;

test("auto-plan on the server fills days up to capacity and skips paused, pinned-aside and odd-sized orders", async () => {
  const items = [order("a"), order("b"), order("c"), order("held", { onHold: true }), order("aside"), order("odd", { size: "custom" })];
  const { fake, saved } = store(items, [], ["aside"]);
  assert.deepEqual((await planWeeks(request(), fake)).sort(), ["a", "b", "c"]);
  const days = [...saved.values()].flatMap((week) => Object.values(week.schedule));
  assert.ok(days.every((day) => day.length <= 2));
});

test("auto-plan keeps pinned and finished work where it is", async () => {
  const week = { weekKey: nextKey, version: 4, schedule: { ...emptyWeekSchedule(),
    Wednesday: [{ id: "pinned", done: false, pinned: true }, { id: "done", done: false }] } };
  const { fake, saved } = store([order("pinned"), order("done", { status: ItemStatus.Done }), order("a")], [week]);
  assert.deepEqual(await planWeeks(request(), fake), ["a"]);
  assert.deepEqual(saved.get(nextKey)!.schedule.Wednesday.slice(0, 2).map((entry) => entry.id), ["pinned", "done"]);
  assert.equal(saved.get(nextKey)!.version, 5);
});

test("auto-plan stops when someone else changed the week", async () => {
  await assert.rejects(planWeeks(request(), store([order("a")], [], [], true).fake), PlanChangedError);
});

test("auto-plan refuses bad requests", () => {
  for (const bad of [null, {}, { trigger: "later" }, { capacity: 0 }, { capacity: "9" }, { days: ["Someday"] }, { days: ["Sunday"] }]) {
    assert.equal(readAutoPlanRequest(bad && { trigger: "manual", days: WEEKDAYS, capacity: 400, ...bad, ...(Object.keys(bad).length ? {} : { days: null }) }), null);
  }
});

test("the paint label adds squares per design and escapes names", () => {
  const html = paintLabelHtml({ day: "Monday", dateLabel: "Jun 1", orders: [
    { item: { design: "Mint" }, squares: 200 }, { item: { design: "Mint" }, squares: 60 }, { item: { design: "<b>odd" }, squares: 50 }, { item: {}, squares: 9 }] })!;
  assert.match(html, /2× · 260 sq ÷ 13 colors/);
  assert.match(html, />22<span/);
  assert.ok(html.includes("&lt;b&gt;odd") && !html.includes("<b>odd"));
  assert.equal(paintLabelHtml({ day: "Monday", dateLabel: "Jun 1", orders: [] }), null);
});
