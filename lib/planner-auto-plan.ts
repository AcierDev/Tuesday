import { addWeeks, format } from "date-fns";
import { scheduleVersion, type VersionedWeeklySchedule } from "@/app/api/weekly-schedules/version";
import { runAutoPlan } from "@/components/production-planning/auto-plan";
import { AUTO_PLAN_DEFAULTS, DAYS, type AutoPlanDayMap } from "@/components/production-planning/planner-config";
import { calculateSquares } from "@/components/production-planning/planner-data";
import { dayKeyToLocalDate, parseDueDay, planWeekStart, type AutoPlanTrigger } from "@/components/production-planning/planner-dates";
import type { OrderMeta } from "@/components/production-planning/types";
import { laDayKey } from "@/lib/debt-metrics";
import { parseSquareSize } from "@/lib/production-metrics";
import { ItemStatus, type DayName, type Item } from "@/typings/types";

export const AUTO_PLAN_LIMITS = { maxCapacity: 100_000 } as const;
const PLANNABLE = new Set<ItemStatus>([ItemStatus.New, ItemStatus.OnDeck, ItemStatus.Wip]);

export type AutoPlanRequest = { trigger: AutoPlanTrigger; days: AutoPlanDayMap; capacity: number };

/** Where the plan is read from and saved to. `saveWeek` returns false when someone else changed the week first. */
export type PlannerStore = {
  weeks: () => Promise<VersionedWeeklySchedule[]>;
  openOrders: () => Promise<Item[]>;
  ordersById: (ids: string[]) => Promise<Item[]>;
  excluded: () => Promise<string[]>;
  createWeek: (weekKey: string) => Promise<void>;
  saveWeek: (week: VersionedWeeklySchedule, baseVersion: number) => Promise<boolean>;
};

export class PlanChangedError extends Error {}

export function readAutoPlanRequest(value: unknown): AutoPlanRequest | null {
  if (!value || typeof value !== "object") return null;
  const { trigger, days, capacity } = value as Record<string, unknown>;
  if (trigger !== "manual" && trigger !== "nightly") return null;
  if (!Array.isArray(days) || !days.every((day) => DAYS.includes(day as DayName))) return null;
  if (typeof capacity !== "number" || !Number.isFinite(capacity) || capacity <= 0 || capacity > AUTO_PLAN_LIMITS.maxCapacity) return null;
  const chosen = Object.fromEntries(Object.keys(AUTO_PLAN_DEFAULTS).map((day) => [day, days.includes(day)])) as AutoPlanDayMap;
  return { trigger, days: chosen, capacity };
}

/** The website's Auto-plan, run on the server for the Mac app. Returns the ids it placed. */
export async function planWeeks({ trigger, days, capacity }: AutoPlanRequest, store: PlannerStore): Promise<string[]> {
  const thisWeek = planWeekStart(dayKeyToLocalDate(laDayKey()));
  const [thisWeekKey, nextWeekKey] = [thisWeek, addWeeks(thisWeek, 1)].map((date) => format(date, "yyyy-MM-dd")) as [string, string];
  const [weeks, open, excluded] = await Promise.all([store.weeks(), store.openOrders(), store.excluded()]);
  const placed = weeks.filter((week) => week.weekKey === thisWeekKey || week.weekKey === nextWeekKey)
    .flatMap((week) => Object.values(week.schedule).flat().map((entry) => entry.id));
  const known = new Set(open.map((item) => item.id));
  const others = await store.ordersById([...new Set(placed)].filter((id) => !known.has(id)));
  const meta = (item: Item): OrderMeta => ({ id: item.id, item, squares: calculateSquares(item), dueDate: parseDueDay(item.dueDate), bucket: "noDue" });
  const result = await runAutoPlan({
    trigger, thisWeekKey, nextWeekKey, autoPlanDays: days, dailyCapacitySquares: capacity,
    allOrdersById: new Map([...others, ...open].map((item) => [item.id, meta(item)])),
    // The same orders the planner page offers: unfinished, not paused, with a real size.
    availableOrders: open.filter((item) => !item.deleted && !item.onHold && PLANNABLE.has(item.status) && parseSquareSize(item.size) !== null),
    excludedItemIds: new Set(excluded),
    getSchedules: () => weeks,
    createWeek: store.createWeek,
    updateSchedule: async (_weekKey, week) => {
      if (!(await store.saveWeek(week, scheduleVersion(week)))) throw new PlanChangedError("The plan changed while it was being made.");
    },
  });
  if (!result) throw new Error("A week could not be created.");
  return result;
}
