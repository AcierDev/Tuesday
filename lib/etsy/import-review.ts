import type { Item } from "@/typings/types";

export const needsEtsyImportReview = (item: Pick<Item, "etsyImportReview">) => item.etsyImportReview === true;

export type EtsyReviewAction = "review" | "reopen";

// A cleared import retains false. A manual order can have an Etsy receipt
// without ever having been through the automatic import review workflow.
export function etsyReviewAction(item?: Pick<Item, "etsyImportReview" | "deleted">): EtsyReviewAction | null {
  if (!item || item.deleted || typeof item.etsyImportReview !== "boolean") return null;
  return needsEtsyImportReview(item) ? "review" : "reopen";
}
