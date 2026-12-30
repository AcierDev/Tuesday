import { Binary } from "mongodb";
import type { BoxPicture, BoxRequest, BoxRequestState, BoxResult } from "./requests";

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
  /** Saves a result newer than the one there, for a request a Mac has taken, and removes the older one's picture. */
  report(id: string, result: BoxResult): Promise<boolean>;
  /** False when that result isn't the current one. */
  savePicture(id: string, picture: BoxPicture): Promise<boolean>;
  /** The current result's picture. */
  picture(id: string): Promise<BoxPicture | null>;
}

const DUPLICATE_KEY = 11000;
type Row = Omit<BoxRequest, "id"> & { _id: string };
const toRequest = ({ _id, ...rest }: Row): BoxRequest => ({ id: _id, ...rest });

export function mongoBoxRequestStore(): BoxRequestStore {
  const mode = process.env.NEXT_PUBLIC_MODE;
  if (!mode) throw new Error("NEXT_PUBLIC_MODE is not set.");
  const rows = async () => (await (await import("../../app/api/db/connect")).getDb()).collection<Row>(`box-requests-${mode}`);
  const pictures = async () => (await (await import("../../app/api/db/connect")).getDb()).collection<{ _id: string; at: string; type: BoxPicture["type"]; data: Binary }>(`box-pictures-${mode}`);
  return {
    async report(id, result) {
      const saved = await (await rows()).updateOne({ _id: id, state: { $in: ["sending", "sent"] }, $or: [{ result: { $exists: false } }, { "result.at": { $lt: result.at } }] },
        { $set: { state: "sent", result } });
      if (saved.modifiedCount !== 1) return false;
      await (await pictures()).deleteOne({ _id: id, at: { $lt: result.at } });
      return true;
    },
    async savePicture(id, { at, type, data }) {
      if ((await (await rows()).findOne({ _id: id }))?.result?.at !== at) return false;
      await (await pictures()).replaceOne({ _id: id }, { at, type, data: new Binary(data) }, { upsert: true });
      return (await (await rows()).updateOne({ _id: id, "result.at": at }, { $set: { "result.picture": true } })).matchedCount === 1;
    },
    async picture(id) {
      const [request, row] = await Promise.all([(await rows()).findOne({ _id: id }), (await pictures()).findOne({ _id: id })]);
      return row && row.at === request?.result?.at ? { at: row.at, type: row.type, data: Buffer.from(row.data.buffer) } : null;
    },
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
  const rows = new Map<string, BoxRequest>(), pictures = new Map<string, BoxPicture>();
  const oldest = () => [...rows.values()].sort((a, b) => a.at.localeCompare(b.at)).map((row) => structuredClone(row));
  return {
    async report(id, result) {
      const row = rows.get(id);
      if (!row || row.state === "waiting" || (row.result && row.result.at >= result.at)) return false;
      rows.set(id, { ...row, state: "sent", result });
      pictures.delete(id);
      return true;
    },
    async savePicture(id, picture) {
      const row = rows.get(id);
      if (row?.result?.at !== picture.at) return false;
      rows.set(id, { ...row, result: { ...row.result, picture: true } });
      pictures.set(id, picture);
      return true;
    },
    async picture(id) { return pictures.get(id) ?? null; },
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
