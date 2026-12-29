import { macAreas, type Area } from "../accounts/access-map";
import { AccountInputError } from "../accounts/admin";
import { PHONE_LINK_LIMITS as LIMITS } from "./config";
import type { LinkCommand, LinkItem, PhoneLinkStore } from "./store";

/** Ids are random or keyed fingerprints. They never contain a name, address or Gmail or Etsy id. */
const ID = /^[a-f0-9]{16,64}$/;
const SEALED = /^[A-Za-z0-9+/]+={0,2}$/;

export function readId(value: unknown): string {
  if (typeof value !== "string" || !ID.test(value)) throw new AccountInputError("Invalid id.");
  return value;
}
function readSealed(value: unknown, max: number): string {
  if (typeof value !== "string" || !SEALED.test(value)) throw new AccountInputError("Invalid data.");
  if (value.length > max) throw new AccountInputError("That is too large.");
  return value;
}
const list = (value: unknown, max: number): Record<string, unknown>[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max || value.some((row) => !row || typeof row !== "object")) throw new AccountInputError("Invalid list.");
  return value;
};

/** The section an item or file for an employee belongs to. */
export function readArea(value: unknown): Area {
  const [area] = typeof value === "string" ? macAreas([value as Area]) : [];
  if (!area) throw new AccountInputError("Unknown section.");
  return area;
}

/** What the phone reads: everything that changed after `since`, and how its requests went. `areas` limits an employee to the sections that are on. */
export async function readLink(store: PhoneLinkStore, owner: string, since: number, areas?: readonly Area[]) {
  // Read first: anything saved after this shows up next time.
  const meta = await store.meta(owner);
  if (!meta) return { generation: null, rev: 0, macSeenAt: null, newsAt: null, items: [], commands: [] };
  const [items, commands] = await Promise.all([store.items(owner, since), store.commands(owner, LIMITS.maxCommandsListed)]);
  return { generation: meta.generation, rev: meta.rev, macSeenAt: meta.macSeenAt, newsAt: meta.newsAt ?? null,
    // Removals always pass. Something without a section is never shown to an employee.
    items: items.filter((one) => !areas || one.data === null || areas.some((area) => area === one.area)).map(({ id, rev, data }) => ({ id, rev, data })),
    commands: commands.filter((one) => one.generation === meta.generation).map(({ data: _data, generation: _generation, ...rest }) => rest) };
}

/** The Mac's one call: it leaves changed conversations and results, and picks up requests. */
export async function syncMac(store: PhoneLinkStore, owner: string, input: unknown, now = new Date(), areas?: readonly Area[]) {
  if (!input || typeof input !== "object") throw new AccountInputError("Invalid request.");
  const body = input as Record<string, unknown>;
  const generation = readId(body.generation);
  const at = now.toISOString();
  let meta = await store.meta(owner);
  if (body.fresh === true && meta?.generation !== generation) {
    // A new pairing. Nothing sealed with the old key is any use.
    await store.wipe(owner);
    meta = { owner, generation, rev: 0, macSeenAt: at };
    await store.saveMeta(meta);
  }
  if (!meta || meta.generation !== generation) return { ok: false as const, reason: "generation" as const };

  const changed = list(body.items, LIMITS.maxItemsPerSync);
  const rev = meta.rev + 1;
  const items: LinkItem[] = changed.map((row) => {
    const id = readId(row.id);
    if (row.data === null) return { id, rev, data: null };
    const data = readSealed(row.data, LIMITS.maxItemLength);
    if (!areas) return { id, rev, data };
    const area = readArea(row.area);
    // Turned off while the Mac was working on it.
    return areas.includes(area) ? { id, rev, data, area } : { id, rev, data: null };
  });
  const results = list(body.results, LIMITS.maxCommandsPerSync).map((row) => ({ id: readId(row.id), result: readSealed(row.data, LIMITS.maxCommandLength) }));
  const dropped = Array.isArray(body.dropFiles) ? body.dropFiles.slice(0, LIMITS.maxFiles).map(readId) : [];
  if (items.length && (await store.countItems(owner)) + items.length > LIMITS.maxItems + LIMITS.maxItemsPerSync) throw new AccountInputError("There are too many conversations.");

  await store.saveItems(owner, items);
  await store.removeFiles(owner, dropped);
  for (const { id, result } of results) await store.move(owner, id, "taken", "done", at, result);
  // Only that something arrived, and when. Never who wrote or what.
  const news = body.news === true;
  // The new number is published only after its items are in, so a phone never skips one.
  if (news || items.length || now.getTime() - Date.parse(meta.macSeenAt) >= LIMITS.seenEveryMs) {
    await store.saveMeta({ ...meta, rev: items.length ? rev : meta.rev, macSeenAt: at, ...(news ? { newsAt: at } : {}) });
    await store.dropFinished(owner, new Date(now.getTime() - LIMITS.keepResultsMs).toISOString());
  }

  const commands: Pick<LinkCommand, "id" | "data" | "at">[] = [];
  if (body.take !== false) {
    for (const one of await store.waiting(owner, LIMITS.maxCommandsPerSync)) {
      if (one.generation !== generation) continue;
      if (await store.move(owner, one.id, "waiting", "taken", at)) commands.push({ id: one.id, data: one.data, at: one.at });
    }
  }
  return { ok: true as const, commands, news, ...(areas ? { areas, reset: meta.reset ?? "" } : {}) };
}

export async function addCommand(store: PhoneLinkStore, owner: string, input: unknown, now = new Date()) {
  if (!input || typeof input !== "object") throw new AccountInputError("Invalid request.");
  const body = input as Record<string, unknown>;
  const meta = await store.meta(owner);
  if (!meta || meta.generation !== readId(body.generation)) throw new AccountInputError("This phone needs to be connected to your Mac again.");
  if ((await store.countWaiting(owner)) >= LIMITS.maxWaiting) throw new AccountInputError("Too much is waiting for your Mac. Open Everwood Inbox there first.");
  const at = now.toISOString();
  const command: LinkCommand = { id: readId(body.id), generation: meta.generation, data: readSealed(body.data, LIMITS.maxCommandLength),
    state: "waiting", at, stateAt: at, result: null };
  // The same id twice is a retry of a request that already arrived.
  await store.addCommand(owner, command);
  return { id: command.id };
}

const TOKEN = /^[a-f0-9]{64,200}$/;

export async function addDevice(store: PhoneLinkStore, owner: string, input: unknown, now = new Date()) {
  const body = (input ?? {}) as Record<string, unknown>;
  if (typeof body.token !== "string" || !TOKEN.test(body.token)) throw new AccountInputError("Invalid device.");
  const meta = await store.meta(owner);
  if (!meta || meta.generation !== readId(body.generation)) throw new AccountInputError("This phone needs to be connected to your Mac again.");
  await store.saveDevice(owner, { token: body.token, test: body.test === true, at: now.toISOString() });
  for (const old of (await store.devices(owner)).slice(LIMITS.maxDevices)) await store.removeDevice(owner, old.token);
}
