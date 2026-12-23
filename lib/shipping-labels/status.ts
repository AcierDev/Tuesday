import type {
  ShippingLabelCategory,
  ShippingLabelRecord,
} from "@/types/shipping-labels";
import type { TrackerStatus } from "@/typings/types";

// Only positive shipping statuses prove the carrier has the package.
// A newly created tracker may be unknown until carrier data arrives.
export const SHIPPED_TRACKER_STATUSES: ReadonlySet<TrackerStatus> = new Set([
  "in_transit",
  "out_for_delivery",
  "delivered",
  "available_for_pickup",
]);

// Label exists but the carrier hasn't received the package yet.
export const NOT_YET_SHIPPED_TRACKER_STATUSES: ReadonlySet<TrackerStatus> = new Set([
  "pre_transit",
  "unknown",
]);

type ClassifiableShippingLabel = Pick<
  ShippingLabelRecord,
  "processingStatus" | "tracker"
> & { sourceFileName?: string };

const STICKER_FILE_NAME = /^\s*sticker\b/i;

/**
 * A page that goes on the box but isn't postage, such as delivery directions.
 * Its file name starts with "Sticker". It prints with the labels and is never
 * scanned, counted as a label or used to complete an order.
 */
export function isBoxSticker(record: { sourceFileName?: string }): boolean {
  return STICKER_FILE_NAME.test(record.sourceFileName ?? "");
}

export function classifyShippingLabel(
  record: ClassifiableShippingLabel
): ShippingLabelCategory {
  if (isBoxSticker(record)) return "sticker";
  if (record.processingStatus !== "ready" || !record.tracker) {
    return "issues";
  }

  // A freshly scanned label often reads "unknown" until the carrier has data:
  // it is a usable, printable label, not a problem.
  if (NOT_YET_SHIPPED_TRACKER_STATUSES.has(record.tracker.status)) return "unused";
  return SHIPPED_TRACKER_STATUSES.has(record.tracker.status) ? "used" : "issues";
}

export function canCompleteFutureLabelOrder(
  records: ClassifiableShippingLabel[]
): boolean {
  const postage = records.filter((record) => !isBoxSticker(record));
  return (
    postage.length > 0 &&
    postage.every((record) => classifyShippingLabel(record) === "used")
  );
}

export function isShippingLabelPrintable(
  record: ClassifiableShippingLabel
): boolean {
  return classifyShippingLabel(record) !== "issues";
}
