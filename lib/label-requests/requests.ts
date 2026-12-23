// Requests an employee sends to the owner's Shipping chat, which buys the label.
// The Mac app delivers each one once. Nothing here buys a label.
import { randomUUID } from "node:crypto";
import type { Item } from "@/typings/types";
import { AccountInputError } from "../accounts/admin";
import type { LabelRequestStore } from "./store";

export const LABEL_REQUEST_LIMITS = { maxTextLength: 1000, maxPerOrder: 30, maxBodyBytes: 10_000, maxListed: 50 } as const;

/** waiting: not picked up yet. sending: a Mac has it. sent: in the Shipping chat. closed: kept for the record. */
export type LabelRequestState = "waiting" | "sending" | "sent" | "closed";
export type LabelRequest = {
  id: string;
  orderId: string;
  kind: "buy" | "note";
  text: string;
  by: string;
  byId: string;
  at: string;
  state: LabelRequestState;
  stateAt: string;
  order: { customer: string; design: string; size: string };
};
type Person = { id: string; name: string };
type RequestedOrder = Pick<Item, "id" | "customerName" | "design" | "size">;

/** One open request to buy per order: the id is the lock. */
export const buyId = (orderId: string) => `buy:${orderId}`;

const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Cs}]/gu;
export function readRequestText(value: unknown): string {
  if (value !== undefined && typeof value !== "string") throw new AccountInputError("Invalid instructions.");
  const text = (value ?? "").replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(HIDDEN_CHARACTERS, " ").trimEnd()).join("\n").trim();
  if (text.length > LABEL_REQUEST_LIMITS.maxTextLength) throw new AccountInputError(`Keep it under ${LABEL_REQUEST_LIMITS.maxTextLength} characters.`);
  return text;
}

/** Asks for the label, or adds instructions when it was already asked for. */
export async function addLabelRequest(store: LabelRequestStore, input: { order: RequestedOrder; hasLabel: boolean; kind: unknown; text: unknown; person: Person },
  now = new Date()): Promise<LabelRequest> {
  const { order, person } = input;
  const text = readRequestText(input.text);
  const at = now.toISOString();
  const base = { orderId: order.id, text, by: person.name, byId: person.id, at, state: "waiting" as const, stateAt: at,
    order: { customer: order.customerName ?? "", design: order.design ?? "", size: order.size ?? "" } };
  const existing = await store.forOrder(order.id);
  if (existing.length >= LABEL_REQUEST_LIMITS.maxPerOrder) throw new AccountInputError("Too many messages about this order. Ask an admin.");

  if (input.kind === "note") {
    if (!text) throw new AccountInputError("Type a message first.");
    if (!existing.some((entry) => entry.id === buyId(order.id))) throw new AccountInputError("Ask for the label first.");
    const note: LabelRequest = { ...base, id: randomUUID(), kind: "note" };
    await store.insert(note);
    return note;
  }
  if (input.kind !== "buy") throw new AccountInputError("Unknown request.");
  if (input.hasLabel) throw new AccountInputError("This order already has a label.");
  const buy: LabelRequest = { ...base, id: buyId(order.id), kind: "buy" };
  if (!(await store.insert(buy))) throw new AccountInputError("Someone already asked for this label.");
  return buy;
}

// A Mac takes a request before sending it, so two Macs can't both send it. If the
// app stops in between, it stays "sending" and is never sent again on its own.
const MOVES: Record<string, LabelRequestState> = { take: "waiting", sent: "sending", release: "sending" };
const TARGETS: Record<string, LabelRequestState> = { take: "sending", sent: "sent", release: "waiting" };

export async function moveLabelRequest(store: LabelRequestStore, id: string, action: unknown, now = new Date()): Promise<boolean> {
  const from = typeof action === "string" ? MOVES[action] : undefined;
  const to = typeof action === "string" ? TARGETS[action] : undefined;
  if (!from || !to) throw new AccountInputError("Unknown action.");
  return store.move(id, from, to, now.toISOString());
}

/** Lets the label be asked for again. An employee can only take back a request nobody has picked up. */
export async function closeLabelRequest(store: LabelRequestStore, orderId: string, admin: boolean, now = new Date()): Promise<boolean> {
  const buy = (await store.forOrder(orderId)).find((entry) => entry.id === buyId(orderId));
  if (!buy) return false;
  if (!admin && buy.state !== "waiting") throw new AccountInputError("Shipping already has this request. Ask an admin.");
  // Removing it only from the state we saw keeps a Mac from picking it up at the same moment.
  if (!(await store.remove(buy.id, buy.state))) throw new AccountInputError("This request just changed. Try again.");
  await store.insert({ ...buy, id: randomUUID(), state: "closed", stateAt: now.toISOString() });
  await store.closeNotes(orderId, now.toISOString());
  return true;
}
