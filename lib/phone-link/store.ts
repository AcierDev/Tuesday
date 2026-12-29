// A sealed mailbox between the owner's Mac and phone. Everything in `data` is encrypted
// with a key that only those two devices have, so this server can't read or change it.

export type LinkMeta = { owner: string; generation: string; rev: number; macSeenAt: string; /** When the newest customer message arrived. */ newsAt?: string; /** Changes when a section was deleted here, so the Mac knows its record is out of date. */ reset?: string };
/** An iPhone that wants alerts. `test` is for apps installed straight from Xcode. */
export type LinkDevice = { token: string; test: boolean; at: string };
/** `area` is the section it belongs to. Only copies for employees say it. */
export type LinkItem = { id: string; rev: number; data: string | null; area?: string };
/** waiting: not picked up. taken: the Mac has it, and never gets it twice. done: `result` says how it went. */
export type CommandState = "waiting" | "taken" | "done" | "canceled";
export type LinkCommand = { id: string; generation: string; data: string; state: CommandState; at: string; stateAt: string; result: string | null };

export interface PhoneLinkStore {
  meta(owner: string): Promise<LinkMeta | null>;
  saveMeta(meta: LinkMeta): Promise<void>;
  items(owner: string, since: number): Promise<LinkItem[]>;
  countItems(owner: string): Promise<number>;
  saveItems(owner: string, items: LinkItem[]): Promise<void>;
  /** False when that id is already there. */
  addCommand(owner: string, command: LinkCommand): Promise<boolean>;
  commands(owner: string, limit: number): Promise<LinkCommand[]>;
  countWaiting(owner: string): Promise<number>;
  /** Oldest first. */
  waiting(owner: string, limit: number): Promise<LinkCommand[]>;
  /** True only for the caller that made the change. */
  move(owner: string, id: string, from: CommandState, to: CommandState, at: string, result?: string): Promise<boolean>;
  dropFinished(owner: string, before: string): Promise<void>;
  file(owner: string, id: string): Promise<Buffer | null>;
  /** `area` as on an item, or null. Undefined when the file is not there. */
  fileArea(owner: string, id: string): Promise<string | null | undefined>;
  saveFile(owner: string, id: string, data: Buffer, area?: string): Promise<void>;
  removeFiles(owner: string, ids: string[]): Promise<void>;
  countFiles(owner: string): Promise<number>;
  devices(owner: string): Promise<LinkDevice[]>;
  saveDevice(owner: string, device: LinkDevice): Promise<void>;
  removeDevice(owner: string, token: string): Promise<void>;
  /** Deletes the contents of these sections. The items stay as removals numbered `rev`. */
  clearAreas(owner: string, areas: string[], rev: number): Promise<void>;
  wipe(owner: string): Promise<void>;
}

const DUPLICATE_KEY = 11000;
const key = (owner: string, id: string) => `${owner}:${id}`;
type Kept<T> = T & { _id: string; owner: string };

export function mongoPhoneLinkStore(): PhoneLinkStore {
  const mode = process.env.NEXT_PUBLIC_MODE;
  if (!mode) throw new Error("NEXT_PUBLIC_MODE is not set.");
  const db = async () => (await import("../../app/api/db/connect")).getDb();
  let indexed: Promise<unknown> | undefined;
  const metas = async () => (await db()).collection<LinkMeta & { _id: string }>(`phone-link-${mode}`);
  const items = async () => (await db()).collection<Kept<LinkItem>>(`phone-link-items-${mode}`);
  const commands = async () => (await db()).collection<Kept<LinkCommand>>(`phone-link-commands-${mode}`);
  const files = async () => (await db()).collection<{ _id: string; owner: string; data: unknown; area?: string }>(`phone-link-files-${mode}`);
  const devices = async () => (await db()).collection<Kept<LinkDevice>>(`phone-link-devices-${mode}`);
  const ready = () => (indexed ??= Promise.all([
    items().then((rows) => rows.createIndex({ owner: 1, rev: 1 })),
    commands().then((rows) => rows.createIndex({ owner: 1, state: 1, at: 1 })),
    files().then((rows) => rows.createIndex({ owner: 1 })),
  ]).catch((error) => { indexed = undefined; throw error; }));
  const hidden = { _id: 0, owner: 0 } as const;

  return {
    async meta(owner) { return (await metas()).findOne({ _id: owner }, { projection: { _id: 0 } }) as Promise<LinkMeta | null>; },
    async saveMeta(meta) { await ready(); await (await metas()).replaceOne({ _id: meta.owner }, meta, { upsert: true }); },
    async items(owner, since) {
      return (await items()).find({ owner, rev: { $gt: since } }, { projection: hidden }).sort({ rev: 1 }).toArray() as Promise<LinkItem[]>;
    },
    async countItems(owner) { return (await items()).countDocuments({ owner, data: { $ne: null } }); },
    async saveItems(owner, list) {
      if (!list.length) return;
      await (await items()).bulkWrite(list.map((item) => ({
        replaceOne: { filter: { _id: key(owner, item.id) }, replacement: { owner, ...item }, upsert: true },
      })));
    },
    async addCommand(owner, command) {
      try {
        await (await commands()).insertOne({ _id: key(owner, command.id), owner, ...command });
        return true;
      } catch (error) {
        if ((error as { code?: number }).code === DUPLICATE_KEY) return false;
        throw error;
      }
    },
    async commands(owner, limit) {
      return (await commands()).find({ owner }, { projection: hidden }).sort({ at: -1 }).limit(limit).toArray() as Promise<LinkCommand[]>;
    },
    async countWaiting(owner) { return (await commands()).countDocuments({ owner, state: "waiting" }); },
    async waiting(owner, limit) {
      return (await commands()).find({ owner, state: "waiting" }, { projection: hidden }).sort({ at: 1 }).limit(limit).toArray() as Promise<LinkCommand[]>;
    },
    async move(owner, id, from, to, at, result) {
      const change = { state: to, stateAt: at, ...(result === undefined ? {} : { result }) };
      return (await (await commands()).updateOne({ _id: key(owner, id), state: from }, { $set: change })).modifiedCount === 1;
    },
    async dropFinished(owner, before) {
      await (await commands()).deleteMany({ owner, state: { $in: ["done", "canceled"] }, stateAt: { $lt: before } });
    },
    async file(owner, id) {
      const found = await (await files()).findOne({ _id: key(owner, id) });
      const data = found?.data as { buffer?: Uint8Array } | Uint8Array | undefined;
      if (!data) return null;
      return Buffer.from(data instanceof Uint8Array ? data : data.buffer ?? []);
    },
    async fileArea(owner, id) {
      const found = await (await files()).findOne({ _id: key(owner, id) }, { projection: { area: 1 } });
      return found ? found.area ?? null : undefined;
    },
    async saveFile(owner, id, data, area) {
      await (await files()).replaceOne({ _id: key(owner, id) }, { owner, data, ...(area ? { area } : {}) }, { upsert: true });
    },
    async removeFiles(owner, ids) { if (ids.length) await (await files()).deleteMany({ _id: { $in: ids.map((id) => key(owner, id)) } }); },
    async countFiles(owner) { return (await files()).countDocuments({ owner }); },
    async devices(owner) { return (await devices()).find({ owner }, { projection: hidden }).sort({ at: -1 }).toArray() as Promise<LinkDevice[]>; },
    async saveDevice(owner, device) { await (await devices()).replaceOne({ _id: key(owner, device.token) }, { owner, ...device }, { upsert: true }); },
    async removeDevice(owner, token) { await (await devices()).deleteOne({ _id: key(owner, token) }); },
    async clearAreas(owner, areas, rev) {
      await Promise.all([(await items()).updateMany({ owner, area: { $in: areas } }, { $set: { data: null, rev } }), (await files()).deleteMany({ owner, area: { $in: areas } })]);
    },
    async wipe(owner) {
      await (await metas()).deleteOne({ _id: owner });
      await Promise.all([(await devices()).deleteMany({ owner }), (await items()).deleteMany({ owner }), (await commands()).deleteMany({ owner }), (await files()).deleteMany({ owner })]);
    },
  };
}

/** For tests. */
export function memoryPhoneLinkStore(): PhoneLinkStore {
  const metas = new Map<string, LinkMeta>();
  const items = new Map<string, Kept<LinkItem>>();
  const commands = new Map<string, Kept<LinkCommand>>();
  const files = new Map<string, { owner: string; data: Buffer; area?: string }>();
  const devices = new Map<string, Kept<LinkDevice>>();
  const bare = <T extends object>({ _id: _i, owner: _o, ...rest }: Kept<T>) => structuredClone(rest) as unknown as T;
  const of = (owner: string) => [...commands.values()].filter((row) => row.owner === owner);
  return {
    async meta(owner) { return structuredClone(metas.get(owner) ?? null); },
    async saveMeta(meta) { metas.set(meta.owner, structuredClone(meta)); },
    async items(owner, since) { return [...items.values()].filter((row) => row.owner === owner && row.rev > since).sort((a, b) => a.rev - b.rev).map((row) => bare<LinkItem>(row)); },
    async countItems(owner) { return [...items.values()].filter((row) => row.owner === owner && row.data !== null).length; },
    async saveItems(owner, list) { for (const item of list) items.set(key(owner, item.id), { _id: key(owner, item.id), owner, ...item }); },
    async addCommand(owner, command) {
      if (commands.has(key(owner, command.id))) return false;
      commands.set(key(owner, command.id), { _id: key(owner, command.id), owner, ...command });
      return true;
    },
    async commands(owner, limit) { return of(owner).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit).map((row) => bare<LinkCommand>(row)); },
    async countWaiting(owner) { return of(owner).filter((row) => row.state === "waiting").length; },
    async waiting(owner, limit) { return of(owner).filter((row) => row.state === "waiting").sort((a, b) => a.at.localeCompare(b.at)).slice(0, limit).map((row) => bare<LinkCommand>(row)); },
    async move(owner, id, from, to, at, result) {
      const row = commands.get(key(owner, id));
      if (row?.state !== from) return false;
      commands.set(row._id, { ...row, state: to, stateAt: at, ...(result === undefined ? {} : { result }) });
      return true;
    },
    async dropFinished(owner, before) {
      for (const row of of(owner)) if (["done", "canceled"].includes(row.state) && row.stateAt < before) commands.delete(row._id);
    },
    async file(owner, id) { return files.get(key(owner, id))?.data ?? null; },
    async fileArea(owner, id) { const found = files.get(key(owner, id)); return found ? found.area ?? null : undefined; },
    async saveFile(owner, id, data, area) { files.set(key(owner, id), { owner, data, area }); },
    async removeFiles(owner, ids) { for (const id of ids) files.delete(key(owner, id)); },
    async countFiles(owner) { return [...files.values()].filter((row) => row.owner === owner).length; },
    async devices(owner) { return [...devices.values()].filter((row) => row.owner === owner).sort((a, b) => b.at.localeCompare(a.at)).map((row) => bare<LinkDevice>(row)); },
    async saveDevice(owner, device) { devices.set(key(owner, device.token), { _id: key(owner, device.token), owner, ...device }); },
    async removeDevice(owner, token) { devices.delete(key(owner, token)); },
    async clearAreas(owner, areas, rev) {
      for (const row of items.values()) if (row.owner === owner && row.area && areas.includes(row.area)) Object.assign(row, { data: null, rev });
      for (const [id, row] of files) if (row.owner === owner && row.area && areas.includes(row.area)) files.delete(id);
    },
    async wipe(owner) {
      metas.delete(owner);
      for (const rows of [devices, items, commands, files]) for (const [id, row] of rows) if (row.owner === owner) rows.delete(id);
    },
  };
}

let store: PhoneLinkStore | undefined;
export function phoneLinkStore(): PhoneLinkStore { return (store ??= mongoPhoneLinkStore()); }
export function setPhoneLinkStoreForTests(next: PhoneLinkStore | undefined) { store = next; }
