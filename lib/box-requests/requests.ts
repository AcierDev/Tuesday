// Requests for boxes that go to the owner's Box Making chat, which waits for the owner's OK.
// The Mac app delivers each one once. Nothing here orders or starts anything.
import { AccountInputError } from "../accounts/admin";
import { readRequestText } from "../label-requests/requests";
import type { BoxRequestStore } from "./store";

export const BOX_REQUEST_LIMITS = { maxSizeLength: 40, maxQuantity: 200, maxPerDay: 20, maxBodyBytes: 10_000, maxListed: 20 } as const;
const DAY_MS = 24 * 60 * 60 * 1000;
const FORM_ID = /^[0-9a-f-]{36}$/;

/** waiting: not picked up yet. sending: a Mac has it. sent: in the Box Making chat. */
export type BoxRequestState = "waiting" | "sending" | "sent";
export type BoxRequest = {
  id: string; size: string; quantity: number; text: string;
  by: string; byId: string; at: string; state: BoxRequestState; stateAt: string;
};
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

/** Takes back a request no Mac has picked up. Employees can only take back their own. */
export async function cancelBoxRequest(store: BoxRequestStore, id: string, person: Person, admin: boolean): Promise<boolean> {
  const request = await store.get(id);
  if (!request || (!admin && request.byId !== person.id)) return false;
  if (!(await store.removeWaiting(id))) throw new AccountInputError("Box Making already has this request. Tell an admin.");
  return true;
}
