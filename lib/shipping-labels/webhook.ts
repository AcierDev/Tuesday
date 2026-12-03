import type { Tracker } from "@/typings/types";

export type FutureLabelTrackerUpdateDeps = {
  updateByTrackerId: (
    trackerId: string,
    tracker: Tracker,
    updatedAt: number
  ) => Promise<string[]>;
  evaluateOrderCompletion: (orderId: string) => Promise<boolean | null>;
  now: () => number;
};

export type FutureLabelTrackerUpdateResult = {
  orderId: string;
  completion: boolean | null;
};

export async function applyFutureLabelTrackerUpdate(
  tracker: Tracker,
  deps: FutureLabelTrackerUpdateDeps
): Promise<FutureLabelTrackerUpdateResult[]> {
  const orderIds = await deps.updateByTrackerId(
    tracker.id,
    tracker,
    deps.now()
  );
  const results: FutureLabelTrackerUpdateResult[] = [];
  for (const orderId of orderIds) {
    results.push({ orderId, completion: await deps.evaluateOrderCompletion(orderId) });
  }
  return results;
}
