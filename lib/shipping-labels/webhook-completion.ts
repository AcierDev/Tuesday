import type { FutureLabelTrackerUpdateResult } from "./webhook";
import type { Tracker } from "@/typings/types";
import { SHIPPED_TRACKER_STATUSES } from "./status";

export type TrackerCompletionDeps = {
  applyFutureLabelUpdate: (
    tracker: Tracker
  ) => Promise<FutureLabelTrackerUpdateResult[]>;
  evaluateFutureLabelCompletion: (
    orderId: string
  ) => Promise<boolean | null>;
  completeLegacyOrder: (orderId: string) => Promise<boolean>;
};

export async function processTrackerCompletion(
  tracker: Tracker,
  compatibilityOrderIds: string[],
  deps: TrackerCompletionDeps
): Promise<string[]> {
  const futureUpdates = await deps.applyFutureLabelUpdate(tracker);
  const completionByOrder = new Map(futureUpdates.map(({ orderId, completion }) => [orderId, completion]));
  for (const orderId of new Set(compatibilityOrderIds)) {
    if (!completionByOrder.has(orderId)) {
      completionByOrder.set(orderId, await deps.evaluateFutureLabelCompletion(orderId));
    }
  }

  const completedOrderIds: string[] = [];
  for (const [orderId, completion] of completionByOrder) {
    if (completion === true || (
      completion === null && SHIPPED_TRACKER_STATUSES.has(tracker.status) &&
      await deps.completeLegacyOrder(orderId)
    )) {
      completedOrderIds.push(orderId);
    }
  }
  return completedOrderIds;
}
