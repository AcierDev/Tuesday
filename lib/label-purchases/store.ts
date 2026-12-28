import type { ShippingLabelCarrier } from "@/types/shipping-labels";

/** One bought label. The tracking number is the id, so saving it twice changes nothing. */
export type LabelPurchase = {
  trackingNumber: string;
  carrier: ShippingLabelCarrier | null;
  account: string | null;
  boughtAt: number;
  /** False when the time is only when the file was uploaded. */
  exact: boolean;
  orderId: string | null;
  voided: boolean;
  /** "report" is someone saying so; "label" is read from the label itself. */
  source: "report" | "label";
  savedAt: number;
};

export interface LabelPurchaseStore {
  /** Adds what the label itself shows. Never changes a record that is already there. */
  addFromLabel(purchase: LabelPurchase): Promise<void>;
  /** What someone reported wins over what was read. Keeps a known order when none is given. */
  report(purchase: LabelPurchase): Promise<void>;
  markVoided(trackingNumbers: string[], at: number): Promise<void>;
  since(at: number, limit?: number): Promise<LabelPurchase[]>;
  /** Whether someone reported a label for this order that wasn't voided. */
  hasLive(orderId: string): Promise<boolean>;
}

type Row = Omit<LabelPurchase, "trackingNumber"> & { _id: string };
const toRow = ({ trackingNumber, ...rest }: LabelPurchase): Row => ({ _id: trackingNumber, ...rest });
const toPurchase = ({ _id, ...rest }: Row): LabelPurchase => ({ trackingNumber: _id, ...rest });

export function mongoLabelPurchaseStore(): LabelPurchaseStore {
  const mode = process.env.NEXT_PUBLIC_MODE;
  if (!mode) throw new Error("NEXT_PUBLIC_MODE is not set.");
  const rows = async () => (await (await import("../../app/api/db/connect")).getDb()).collection<Row>(`label-purchases-${mode}`);
  return {
    async addFromLabel(purchase) {
      const { _id, ...rest } = toRow(purchase);
      await (await rows()).updateOne({ _id }, { $setOnInsert: rest }, { upsert: true });
    },
    async report(purchase) {
      const { _id, orderId, ...rest } = toRow(purchase);
      await (await rows()).updateOne({ _id },
        orderId ? { $set: { ...rest, orderId } } : { $set: rest, $setOnInsert: { orderId: null } }, { upsert: true });
    },
    async markVoided(trackingNumbers, at) {
      await (await rows()).updateMany({ _id: { $in: trackingNumbers } }, { $set: { voided: true, savedAt: at } });
    },
    async since(at, limit = 0) {
      return (await (await rows()).find({ boughtAt: { $gte: at } }).sort({ boughtAt: -1 }).limit(limit).toArray()).map(toPurchase);
    },
    async hasLive(orderId) { return Boolean(await (await rows()).findOne({ orderId, source: "report", voided: false }, { projection: { _id: 1 } })); },
  };
}

/** For tests. */
export function memoryLabelPurchaseStore(): LabelPurchaseStore {
  const saved = new Map<string, LabelPurchase>();
  return {
    async addFromLabel(purchase) { if (!saved.has(purchase.trackingNumber)) saved.set(purchase.trackingNumber, { ...purchase }); },
    async report(purchase) {
      saved.set(purchase.trackingNumber, { ...purchase, orderId: purchase.orderId ?? saved.get(purchase.trackingNumber)?.orderId ?? null });
    },
    async markVoided(trackingNumbers, at) {
      for (const id of trackingNumbers) { const row = saved.get(id); if (row) saved.set(id, { ...row, voided: true, savedAt: at }); }
    },
    async since(at, limit) {
      return [...saved.values()].filter((row) => row.boughtAt >= at).sort((a, b) => b.boughtAt - a.boughtAt).slice(0, limit || undefined);
    },
    async hasLive(orderId) { return [...saved.values()].some((row) => row.orderId === orderId && row.source === "report" && !row.voided); },
  };
}

let store: LabelPurchaseStore | undefined;
export function labelPurchaseStore(): LabelPurchaseStore { return (store ??= mongoLabelPurchaseStore()); }
export function setLabelPurchaseStoreForTests(next: LabelPurchaseStore | undefined) { store = next; }
