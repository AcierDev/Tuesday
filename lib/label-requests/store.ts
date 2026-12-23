import type { LabelRequest, LabelRequestState } from "./requests";

export interface LabelRequestStore {
  /** Open messages about an order, oldest first. */
  forOrder(orderId: string): Promise<LabelRequest[]>;
  waiting(limit: number): Promise<LabelRequest[]>;
  /** False when that id is already there. */
  insert(request: LabelRequest): Promise<boolean>;
  /** True only for the caller that made the change. */
  move(id: string, from: LabelRequestState, to: LabelRequestState, at: string): Promise<boolean>;
  remove(id: string, state: LabelRequestState): Promise<boolean>;
  closeNotes(orderId: string, at: string): Promise<void>;
}

const DUPLICATE_KEY = 11000;
type Row = Omit<LabelRequest, "id"> & { _id: string };
const toRequest = ({ _id, ...rest }: Row): LabelRequest => ({ id: _id, ...rest });

export function mongoLabelRequestStore(): LabelRequestStore {
  const mode = process.env.NEXT_PUBLIC_MODE;
  if (!mode) throw new Error("NEXT_PUBLIC_MODE is not set.");
  const rows = async () => (await (await import("../../app/api/db/connect")).getDb()).collection<Row>(`label-requests-${mode}`);
  return {
    async forOrder(orderId) {
      return (await (await rows()).find({ orderId, state: { $ne: "closed" } }).sort({ at: 1 }).toArray()).map(toRequest);
    },
    async waiting(limit) {
      return (await (await rows()).find({ state: "waiting" }).sort({ at: 1 }).limit(limit).toArray()).map(toRequest);
    },
    async insert({ id, ...rest }) {
      try {
        await (await rows()).insertOne({ _id: id, ...rest });
        return true;
      } catch (error) {
        if ((error as { code?: number }).code === DUPLICATE_KEY) return false;
        throw error;
      }
    },
    async move(id, from, to, at) {
      return (await (await rows()).updateOne({ _id: id, state: from }, { $set: { state: to, stateAt: at } })).modifiedCount === 1;
    },
    async remove(id, state) { return (await (await rows()).deleteOne({ _id: id, state })).deletedCount === 1; },
    async closeNotes(orderId, at) {
      await (await rows()).updateMany({ orderId, state: { $ne: "closed" } }, { $set: { state: "closed", stateAt: at } });
    },
  };
}

/** For tests. */
export function memoryLabelRequestStore(): LabelRequestStore {
  const rows = new Map<string, LabelRequest>();
  const list = (keep: (row: LabelRequest) => boolean) => [...rows.values()].filter(keep)
    .sort((a, b) => a.at.localeCompare(b.at)).map((row) => structuredClone(row));
  return {
    async forOrder(orderId) { return list((row) => row.orderId === orderId && row.state !== "closed"); },
    async waiting(limit) { return list((row) => row.state === "waiting").slice(0, limit); },
    async insert(request) {
      if (rows.has(request.id)) return false;
      rows.set(request.id, structuredClone(request));
      return true;
    },
    async move(id, from, to, at) {
      const row = rows.get(id);
      if (row?.state !== from) return false;
      rows.set(id, { ...row, state: to, stateAt: at });
      return true;
    },
    async remove(id, state) { return rows.get(id)?.state === state && rows.delete(id); },
    async closeNotes(orderId, at) {
      for (const row of rows.values()) if (row.orderId === orderId && row.state !== "closed") rows.set(row.id, { ...row, state: "closed", stateAt: at });
    },
  };
}

let store: LabelRequestStore | undefined;
export function labelRequestStore(): LabelRequestStore { return (store ??= mongoLabelRequestStore()); }
export function setLabelRequestStoreForTests(next: LabelRequestStore | undefined) { store = next; }
