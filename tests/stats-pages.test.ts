import assert from "node:assert/strict";
import { test } from "node:test";

import { laDayKey, laWallClockMs, shiftDayKey } from "../lib/debt-metrics";
import { computeHealthScore, type GluedEvent } from "../lib/production-metrics";
import { buildStatsPage, STATS_PAGES, UnknownRangeError, type PageSources } from "../lib/server/stats-pages";
import type { Block } from "../lib/server/stats-pages/blocks";
import { weeklyPage } from "../lib/server/stats-pages/weekly";
import { buildFulfillmentWeek } from "../lib/reporting/fulfillment";
import { summarizeMarketingWeek } from "../lib/reporting/marketing";
import { precedingWindow } from "../lib/reporting/window";
import { SECTIONS } from "../app/stats/components/sections";
import { ItemStatus, type Item } from "../typings/types";

const NOON = 12;
const today = laDayKey();
const day = (offset: number) => shiftDayKey(today, offset);
const order = (id: string, fields: Partial<Item>) => ({ id, customerName: `Customer ${id}`, createdAt: laWallClockMs(day(-20), NOON), index: 0, visible: true, deleted: false, notes: "internal notes", ...fields }) as Item;

const orders = [
  order("late", { status: ItemStatus.Wip, dueDate: day(-5), size: "16 x 10", design: "Tidal" as Item["design"] }),
  order("next", { status: ItemStatus.New, dueDate: day(2), size: "10 x 10" }),
  order("done-late", { status: ItemStatus.Done, dueDate: day(-3), completedAt: laWallClockMs(day(-1), NOON), size: "8 x 8", shippingDetails: { state: "nv" } as Item["shippingDetails"] }),
  order("done-early", { status: ItemStatus.Done, dueDate: day(4), completedAt: laWallClockMs(day(-1), NOON), size: "8 x 8" }),
];
const gluedEvents = [{ itemId: "done-late", dayKey: day(-1), timestamp: laWallClockMs(day(-1), NOON), squares: 64, customerName: "Customer done-late", design: "Tidal", size: "8 x 8" }] as unknown as GluedEvent[];
const snapshots = async (start: string, end: string) => [{ date: start, value: null, recorded: false }, { date: day(-1), value: 9, recorded: true }, { date: end, value: 5, recorded: true }];
const empty: PageSources = { items: async () => [], statusActivities: async () => [], trackers: async () => [], glued: async () => ({ events: [], buckets: [] }), debt: async () => [], backlog: async () => [], briefing: async () => null };
const full: PageSources = {
  ...empty,
  items: async () => orders,
  glued: async (start, end) => ({ events: gluedEvents, buckets: [start, day(-1), end].map((date) => ({ date, value: date === day(-1) ? 64 : 0 })) }),
  debt: snapshots,
  backlog: snapshots,
};

const find = <K extends Block["kind"]>(blocks: Block[], kind: K, title?: string) => blocks.find((b) => b.kind === kind && (!title || ("title" in b && b.title === title))) as Extract<Block, { kind: K }>;
const tile = (blocks: Block[], label: string) => blocks.flatMap((b) => (b.kind === "tiles" ? b.tiles : [])).find((t) => t.label === label);

test("every stats page on the website has an app page, or its own app screen", () => {
  const website = SECTIONS.flatMap((g) => g.items.map((i) => i.href.replace("/stats/", "")));
  const ownScreens = new Set(["weekly", "activity"]);
  assert.deepEqual(website.filter((key) => !ownScreens.has(key) && !STATS_PAGES[key]), []);
});

test("every page builds at every range, with orders and without, and never leaks bad numbers or notes", async () => {
  for (const [key, entry] of Object.entries(STATS_PAGES)) {
    for (const range of entry.ranges?.map((r) => r.key) ?? [null]) {
      for (const sources of [empty, full]) {
        const text = JSON.stringify(await buildStatsPage(key, sources, range));
        assert.doesNotMatch(text, /NaN|Infinity|undefined|internal notes/, `${key} at ${range}`);
      }
    }
  }
});

test("pages show the same numbers as the website's math", async () => {
  const overview = (await buildStatsPage("overview", full))!;
  assert.equal(overview.headline, "2 items shipped, 2 in flight");
  assert.equal(tile(overview.blocks, "Time Debt")?.value, "5 d");
  assert.equal(tile(overview.blocks, "On-time")?.value, "50%");
  assert.equal(tile(overview.blocks, "Health")?.value, `${computeHealthScore(orders).total}`);
  const combined = find(overview.blocks, "combined");
  assert.ok(combined.series.every((s) => s.values.length === combined.dates.length));
  assert.equal(combined.series.find((s) => s.key === "shipped")?.values.at(-2), 2);

  const debt = (await buildStatsPage("debt", full))!;
  assert.equal(debt.headline, "−5");
  assert.equal(tile(debt.blocks, "30 days peak")?.value, "9 d");
  assert.equal(find(debt.blocks, "table", "Overdue items").rows.length, 1);

  const backlog = (await buildStatsPage("backlog", full))!;
  assert.equal(backlog.headline, "260");
  assert.equal(find(backlog.blocks, "cards").cards.find((c) => c.title === ItemStatus.Wip)?.value, "160");

  const glued = (await buildStatsPage("glued", full))!;
  assert.equal(glued.headline, "64");
  assert.equal(find(glued.blocks, "bars").title, "Daily squares · 7 days");
  assert.equal(find((await buildStatsPage("glued", full, "30d"))!.blocks, "bars").title, "Weekly squares · 30 days");
  assert.deepEqual(find((await buildStatsPage("map", full))!.blocks, "map").states.map((s) => s.state), ["NV"]);
});

test("a page keeps its own ranges, and an unknown page or range is refused", async () => {
  assert.equal((await buildStatsPage("throughput", empty, "lastMonth"))?.choices?.value, "lastMonth");
  assert.equal((await buildStatsPage("today", empty, "90d"))?.choices, undefined);
  assert.equal(await buildStatsPage("constructor", empty), null);
  await assert.rejects(buildStatsPage("trending", empty, "365d"), UnknownRangeError);
});

test("the weekly report turns into a page with missing numbers named, not zeroed", () => {
  const window = { start: day(-7), end: day(-1) };
  const week = (w: typeof window) => ({ window: w, fulfillment: buildFulfillmentWeek(orders, [], w), datedSnapshots: { backlog: null, health: null }, marketing: summarizeMarketingWeek([], w) });
  const page = weeklyPage({ generatedAt: "", timeZone: "", note: "", current: week(window), prior: week(precedingWindow(window)) } as Parameters<typeof weeklyPage>[0]);
  assert.equal(tile(page.blocks, "Completed items")?.value, "2");
  assert.match(JSON.stringify(page), /Not available/);
  assert.doesNotMatch(JSON.stringify(page), /NaN|undefined/);
});
