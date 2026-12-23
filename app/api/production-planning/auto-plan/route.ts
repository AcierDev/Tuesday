import { NextResponse } from "next/server";
import { getDb } from "@/app/api/db/connect";
import { emptyWeekSchedule, HTTP_CONFLICT, versionedScheduleFilter, type VersionedWeeklySchedule } from "@/app/api/weekly-schedules/version";
import { PlanChangedError, planWeeks, readAutoPlanRequest, type PlannerStore } from "@/lib/planner-auto-plan";
import { ItemStatus, type Item } from "@/typings/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const HTTP_BAD_REQUEST = 400;
const HTTP_SERVER_ERROR = 500;
const EXCLUDED_ID = "excluded-from-auto-plan";
const FIELDS = { _id: 0, id: 1, customerName: 1, design: 1, size: 1, status: 1, dueDate: 1, onHold: 1, isWip: 1, deleted: 1, visible: 1 } as const;

async function mongoStore(): Promise<PlannerStore> {
  const db = await getDb();
  const mode = process.env.NEXT_PUBLIC_MODE;
  const weeks = db.collection<VersionedWeeklySchedule>(`weeklySchedules-${mode}`);
  const items = db.collection<Item>(`items-${mode}`);
  const meta = db.collection<{ _id: string; itemIds: string[] }>(`production-planning-meta-${mode}`);
  return {
    weeks: () => weeks.find({}).toArray(),
    openOrders: () => items.find({ visible: true, deleted: false, status: { $in: [ItemStatus.New, ItemStatus.OnDeck, ItemStatus.Wip] } }, { projection: FIELDS }).toArray(),
    ordersById: async (ids) => (ids.length ? items.find({ id: { $in: ids } }, { projection: FIELDS }).toArray() : []),
    excluded: async () => (await meta.findOne({ _id: EXCLUDED_ID }))?.itemIds ?? [],
    createWeek: async (weekKey) => {
      await weeks.updateOne({ weekKey }, { $setOnInsert: { weekKey, schedule: emptyWeekSchedule(), version: 0 } }, { upsert: true });
    },
    saveWeek: async ({ weekKey, schedule }, baseVersion) =>
      (await weeks.updateOne(versionedScheduleFilter(weekKey, baseVersion), { $set: { schedule, version: baseVersion + 1 } })).matchedCount === 1,
  };
}

// Body: { trigger: "manual" | "nightly", days: weekday names, capacity: squares per day }.
export async function POST(request: Request) {
  const input = readAutoPlanRequest(await request.json().catch(() => null));
  if (!input) return NextResponse.json({ error: "Invalid request." }, { status: HTTP_BAD_REQUEST, headers: NO_STORE });
  try {
    return NextResponse.json({ placed: await planWeeks(input, await mongoStore()) }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof PlanChangedError) return NextResponse.json({ error: error.message }, { status: HTTP_CONFLICT, headers: NO_STORE });
    console.error("Auto-plan failed", error);
    return NextResponse.json({ error: "Auto-plan could not finish." }, { status: HTTP_SERVER_ERROR, headers: NO_STORE });
  }
}
