import { getDb } from "@/app/api/db/connect";
import {
  BACKLOG_SNAPSHOTS_COLLECTION,
  type BacklogSnapshot,
} from "@/app/api/backlog-snapshots/record-snapshot";
import {
  DEBT_SNAPSHOTS_COLLECTION,
  type DebtSnapshot,
} from "@/app/api/debt-snapshots/record-snapshot";
import {
  buildSnapshotSeries,
  type SnapshotSeriesPoint,
} from "@/app/api/debt-snapshots/snapshot-helpers";
import { dayDiffKeys } from "@/lib/debt-metrics";

// One point per day of [start, end], carrying the last known value across
// gaps. Days before the first-ever snapshot come back as null.
async function loadSeries<T extends { date: string }>(
  collection: string,
  field: keyof T & string,
  start: string,
  end: string
): Promise<SnapshotSeriesPoint[]> {
  const days = dayDiffKeys(start, end) + 1;
  const db = await getDb();
  // The window's rows plus one earlier row to carry forward from.
  const rowsDesc = (await db
    .collection(collection)
    .find({ date: { $lte: end } }, { projection: { _id: 0, date: 1, [field]: 1 } })
    .sort({ date: -1 })
    .limit(days + 1)
    .toArray()) as unknown as T[];
  return buildSnapshotSeries(rowsDesc, start, days, (row) => row[field] as number);
}

export const loadDebtSeries = (start: string, end: string) =>
  loadSeries<DebtSnapshot>(DEBT_SNAPSHOTS_COLLECTION, "totalDebt", start, end);
export const loadBacklogSeries = (start: string, end: string) =>
  loadSeries<BacklogSnapshot>(BACKLOG_SNAPSHOTS_COLLECTION, "squares", start, end);
