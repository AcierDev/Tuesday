import { FEDEX_PICKUP } from "@/config/fedex-pickup";
import { pickupStatus, unknownPickup, type PickupLabel, type PickupStatus } from "@/lib/fedex-pickup";
import type { ShippingLabelRecord } from "@/types/shipping-labels";
import { labelPurchaseStore } from "./store";

const LOOKBACK_MS = FEDEX_PICKUP.lookbackDays * 24 * 60 * 60_000;

type UploadedFedEx = Pick<ShippingLabelRecord, "trackingNumber" | "createdAt">;
/** FedEx labels on orders, including pictures whose text can't be read. */
async function uploadedFedEx(since: number): Promise<UploadedFedEx[]> {
  const { getDb } = await import("../../app/api/db/connect");
  const { shippingLabelCollection } = await import("../shipping-labels/repository");
  return shippingLabelCollection(await getDb())
    .find({ carrier: "FedEx", createdAt: { $gte: since } }, { projection: { _id: 0, trackingNumber: 1, createdAt: 1 } }).toArray();
}
let uploads = uploadedFedEx;
export function setUploadedFedExForTests(next: typeof uploadedFedEx | undefined) { uploads = next ?? uploadedFedEx; }

export async function currentPickupStatus(now = Date.now()): Promise<PickupStatus> {
  try {
    const [bought, uploaded] = await Promise.all([labelPurchaseStore().since(now - LOOKBACK_MS), uploads(now - LOOKBACK_MS)]);
    const known = new Set(bought.map((label) => label.trackingNumber));
    const labels: PickupLabel[] = [
      ...bought.filter((label) => label.carrier === "FedEx"),
      ...uploaded.filter((label) => !label.trackingNumber || !known.has(label.trackingNumber))
        .map((label) => ({ account: null, boughtAt: label.createdAt, exact: false })),
    ];
    return pickupStatus(labels, now);
  } catch (error) {
    console.error(`Could not work out the FedEx pickup: ${error instanceof Error ? error.name : "unknown error"}`);
    return unknownPickup("The label records couldn’t be read just now.", now);
  }
}
