// Requests for boxes that go to the owner's Box Making chat, which waits for the owner's OK.
// The Mac app delivers each one once. Nothing here orders or starts anything.
import { AccountInputError } from "../accounts/admin";
import { readRequestText } from "../label-requests/requests";
import type { BoxRequestStore } from "./store";

export const BOX_REQUEST_LIMITS = { maxSizeLength: 40, maxQuantity: 200, maxPerDay: 20, maxBodyBytes: 10_000, maxListed: 20,
  maxResultLength: 2_000, maxBuyLength: 300, maxSheets: 999, maxPictureBytes: 2 * 1024 * 1024, clockSlackMs: 10 * 60_000 } as const;
const DAY_MS = 24 * 60 * 60 * 1000;
const FORM_ID = /^[0-9a-f-]{36}$/;

/** waiting: not picked up yet. sending: a Mac has it. sent: in the Box Making chat. */
export type BoxRequestState = "waiting" | "sending" | "sent";
export type BoxRequest = {
  id: string; size: string; quantity: number; text: string;
  by: string; byId: string; at: string; state: BoxRequestState; stateAt: string;
  result?: BoxResult;
};
/** What the Box Making chat said. done: the plan is ready, nothing is ordered or cut. question: it needs the owner's answer first. */
export type BoxResult = {
  kind: "done" | "question"; text: string; /** Cardboard sheets. */ sheets: number | null; /** What must be bought. */ buy: string;
  picture: boolean; at: string;
};
export type BoxPicture = { at: string; type: "image/png" | "image/jpeg"; data: Buffer };
type Person = { id: string; name: string };

/** The form keeps its id when it tries again, so a lost reply can't ask twice. */
export async function addBoxRequest(store: BoxRequestStore, input: { id?: unknown; size?: unknown; quantity?: unknown; text?: unknown }, person: Person,
  now = new Date()): Promise<BoxRequest> {
  if (typeof input.id !== "string" || !FORM_ID.test(input.id)) throw new AccountInputError("Invalid request.");
  const size = readRequestText(input.size).replace(/\s+/g, " ");
  if (!size || size.length > BOX_REQUEST_LIMITS.maxSizeLength) throw new AccountInputError("Choose a size.");
  const quantity = input.quantity;
  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > BOX_REQUEST_LIMITS.maxQuantity) {
    throw new AccountInputError(`Choose from 1 to ${BOX_REQUEST_LIMITS.maxQuantity} boxes.`);
  }
  const at = now.toISOString();
  const request: BoxRequest = { id: input.id, size, quantity, text: readRequestText(input.text), by: person.name, byId: person.id, at, state: "waiting", stateAt: at };
  const saved = await store.get(request.id);
  if (saved?.byId === person.id) return saved;
  if (await store.countSince(person.id, new Date(now.getTime() - DAY_MS).toISOString()) >= BOX_REQUEST_LIMITS.maxPerDay) {
    throw new AccountInputError("That’s a lot of requests for one day. Ask an admin.");
  }
  if (!(await store.insert(request))) throw new AccountInputError("Invalid request.");
  return request;
}

// Taken before it is sent, so two Macs can't both send it. If the app stops in
// between, it stays "sending" and is never sent again on its own.
const MOVES: Record<string, [BoxRequestState, BoxRequestState]> = {
  take: ["waiting", "sending"], sent: ["sending", "sent"], release: ["sending", "waiting"],
};
export async function moveBoxRequest(store: BoxRequestStore, id: string, action: unknown, now = new Date()): Promise<boolean> {
  const move = typeof action === "string" && Object.hasOwn(MOVES, action) ? MOVES[action] : undefined;
  if (!move) throw new AccountInputError("Unknown action.");
  return store.move(id, move[0], move[1], now.toISOString());
}

export function readReportTime(value: unknown, now = new Date()): string {
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  if (Number.isNaN(time) || time > now.getTime() + BOX_REQUEST_LIMITS.clockSlackMs) throw new AccountInputError("Invalid time.");
  return new Date(time).toISOString();
}
function readResult(input: unknown, now: Date): BoxResult {
  const { kind, text, sheets = null, buy = "", at } = (input ?? {}) as Record<string, unknown>;
  if (kind !== "done" && kind !== "question") throw new AccountInputError("Invalid result.");
  if (typeof text !== "string" || !text.trim() || text.length > BOX_REQUEST_LIMITS.maxResultLength) throw new AccountInputError("Invalid text.");
  if (typeof buy !== "string" || buy.length > BOX_REQUEST_LIMITS.maxBuyLength) throw new AccountInputError("Invalid shopping note.");
  if (sheets !== null && (typeof sheets !== "number" || !Number.isInteger(sheets) || sheets < 0 || sheets > BOX_REQUEST_LIMITS.maxSheets)) throw new AccountInputError("Invalid sheet count.");
  return { kind, text: text.trim(), sheets, buy: buy.trim(), picture: false, at: readReportTime(at, now) };
}

/** Keeps the chat's newest result. Saying the same one twice changes nothing. */
export async function reportBoxResult(store: BoxRequestStore, id: string, input: unknown, now = new Date()): Promise<"saved" | "missing" | "older"> {
  const result = readResult(input, now);
  if (await store.report(id, result)) return "saved";
  const request = await store.get(id);
  if (!request) return "missing";
  return request.result?.at === result.at ? "saved" : "older";
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), JPEG = Buffer.from([0xff, 0xd8, 0xff]);
/** Goes by the bytes, never by what the sender calls it. */
export const pictureType = (data: Buffer): BoxPicture["type"] | null =>
  data.subarray(0, PNG.length).equals(PNG) ? "image/png" : data.subarray(0, JPEG.length).equals(JPEG) ? "image/jpeg" : null;

/** Takes back a request no Mac has picked up. Employees can only take back their own. */
export async function cancelBoxRequest(store: BoxRequestStore, id: string, person: Person, admin: boolean): Promise<boolean> {
  const request = await store.get(id);
  if (!request || (!admin && request.byId !== person.id)) return false;
  if (!(await store.removeWaiting(id))) throw new AccountInputError("Box Making already has this request. Tell an admin.");
  return true;
}
