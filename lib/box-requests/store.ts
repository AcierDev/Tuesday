import type { BoxRequest, BoxRequestState } from "./requests";

export interface BoxRequestStore {
  get(id: string): Promise<BoxRequest | null>;
  /** Newest first. */
  recent(limit: number): Promise<BoxRequest[]>;
  /** Oldest first. */
  waiting(limit: number): Promise<BoxRequest[]>;
  countSince(personId: string, at: string): Promise<number>;
  /** False when that id is already there. */
  insert(request: BoxRequest): Promise<boolean>;
  /** True only for the caller that made the change. */
  move(id: string, from: BoxRequestState, to: BoxRequestState, at: string): Promise<boolean>;
  removeWaiting(id: string): Promise<boolean>;
}

const DUPLICATE_KEY = 11000;
type Row = Omit<BoxRequest, "id"> & { _id: string };
const toRequest = ({ _id, ...rest }: Row): BoxRequest => ({ id: _id, ...rest });

export function mongoBoxRequestStore(): BoxRequestStore {
  const mode = process.env.NEXT_PUBLIC_MODE;
  if (!mode) throw new Error("NEXT_PUBLIC_MODE is not set.");
  const rows = async () => (await (await import("../../app/api/db/connect")).getDb()).collection<Row>(`box-requests-${mode}`);
  return {
    async get(id) { const row = await (await rows()).findOne({ _id: id }); return row && toRequest(row); },
    async recent(limit) { return (await (await rows()).find({}).sort({ at: -1 }).limit(limit).toArray()).map(toRequest); },
    async waiting(limit) { return (await (await rows()).find({ state: "waiting" }).sort({ at: 1 }).limit(limit).toArray()).map(toRequest); },
    async countSince(byId, at) { return (await (await rows()).find({ byId, at: { $gte: at } }).toArray()).length; },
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
    async removeWaiting(id) { return (await (await rows()).deleteOne({ _id: id, state: "waiting" })).deletedCount === 1; },
  };
}

/** For tests. */
export function memoryBoxRequestStore(): BoxRequestStore {
  const rows = new Map<string, BoxRequest>();
  const oldest = () => [...rows.values()].sort((a, b) => a.at.localeCompare(b.at)).map((row) => structuredClone(row));
  return {
    async get(id) { return structuredClone(rows.get(id) ?? null); },
    async recent(limit) { return oldest().reverse().slice(0, limit); },
    async waiting(limit) { return oldest().filter((row) => row.state === "waiting").slice(0, limit); },
    async countSince(byId, at) { return oldest().filter((row) => row.byId === byId && row.at >= at).length; },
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
    async removeWaiting(id) { return rows.get(id)?.state === "waiting" && rows.delete(id); },
  };
}

let store: BoxRequestStore | undefined;
export function boxRequestStore(): BoxRequestStore { return (store ??= mongoBoxRequestStore()); }
export function setBoxRequestStoreForTests(next: BoxRequestStore | undefined) { store = next; }
