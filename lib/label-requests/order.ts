import type { Document } from "mongodb";
import type { Item } from "@/typings/types";
import { labelPurchaseStore } from "../label-purchases/store";
import { listShippingLabels } from "../shipping-labels/repository";
import { isBoxSticker } from "../shipping-labels/status";

export type LabelOrder = { order: Pick<Item, "id" | "customerName" | "design" | "size">; hasLabel: boolean };

/** The order as saved, and whether any label (not just a box sticker) is on it: bought here, reported as bought, uploaded, or an older PDF. */
export async function findLabelOrder(orderId: string): Promise<LabelOrder | null> {
  const db = await (await import("../../app/api/db/connect")).getDb();
  const order = await db.collection<Document>(`items-${process.env.NEXT_PUBLIC_MODE}`)
    .findOne({ id: orderId, deleted: { $ne: true } }, { projection: { _id: 0, id: 1, customerName: 1, design: 1, size: 1, purchasedShipment: 1 } }) as unknown as Item | null;
  if (!order) return null;
  if (order.purchasedShipment || (await labelPurchaseStore().hasLive(orderId)) || (await listShippingLabels(db, orderId)).some((label) => !isBoxSticker(label))) return { order, hasLabel: true };
  const { listLabelsForOrder } = await import("../s3-client");
  return { order, hasLabel: (await listLabelsForOrder(orderId)).length > 0 };
}

type Finder = typeof findLabelOrder;
let finder: Finder = findLabelOrder;
export const labelOrder: Finder = (orderId) => finder(orderId);
export function setLabelOrderForTests(next: Finder | undefined) { finder = next ?? findLabelOrder; }
