// Records a label from its own PDF when it is uploaded, so the pickup tag stays
// right even when nobody reports the purchase. No AI is used.
import { FEDEX_LABEL_SYSTEMS } from "@/config/fedex-pickup";
import { labelPageTexts, trackingFromLabelText } from "@/lib/shipping-label-text";
import { labelPurchaseStore, type LabelPurchaseStore } from "./store";

const FEDEX_SYSTEM = /CAD:\s*(\d+)\//;

export function fedexAccountFromText(text: string): string | null {
  return FEDEX_LABEL_SYSTEMS[FEDEX_SYSTEM.exec(text)?.[1] ?? ""] ?? null;
}

/** Never throws: an upload must not fail because of this. */
export async function recordUploadedLabel(pdf: Buffer, orderId: string | null,
  store: () => LabelPurchaseStore = labelPurchaseStore, now = Date.now()): Promise<void> {
  try {
    for (const text of await labelPageTexts(pdf)) {
      const found = trackingFromLabelText(text);
      if (!found) continue;
      await store().addFromLabel({
        trackingNumber: found.trackingNumber, carrier: found.carrier,
        account: found.carrier === "FedEx" ? fedexAccountFromText(text) : null,
        boughtAt: now, exact: false, orderId, voided: false, source: "label", savedAt: now,
      });
    }
  } catch (error) {
    console.error(`Could not record an uploaded label: ${error instanceof Error ? error.name : "unknown error"}`);
  }
}
