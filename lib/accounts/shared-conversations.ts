import { AccountInputError } from "./admin";
import { SHARED_CONVERSATION_LIMITS as LIMITS } from "./config";

export type SharedMessage = { from: "customer" | "us"; at: string; text: string };
export type SharedConversation = {
  /** Same conversation, same id: sharing again updates it. */
  id: string;
  title: string;
  customer: string;
  source: "etsy" | "email" | "other";
  order: string;
  note: string;
  messages: SharedMessage[];
  sharedBy: string;
  sharedAt: string;
};

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
const SOURCES = ["etsy", "email", "other"] as const;

const text = (value: unknown, max: number, label: string, required = false): string => {
  const result = typeof value === "string" ? value.trim() : "";
  if (value !== undefined && typeof value !== "string") throw new AccountInputError(`Invalid ${label}.`);
  if (required && !result) throw new AccountInputError(`Missing ${label}.`);
  if (result.length > max) throw new AccountInputError(`The ${label} is too long.`);
  return result;
};

/** Keeps only the known fields, so nothing else in the sender's record is shared. */
export function readSharedConversation(input: unknown, sharedBy: string, now = new Date()): SharedConversation {
  if (!input || typeof input !== "object") throw new AccountInputError("Invalid conversation.");
  const body = input as Record<string, unknown>;
  const id = text(body.id, LIMITS.maxFieldLength, "conversation id", true);
  if (!ID_PATTERN.test(id)) throw new AccountInputError("Invalid conversation id.");
  const source = SOURCES.find((known) => known === body.source) ?? "other";
  if (!Array.isArray(body.messages) || !body.messages.length) throw new AccountInputError("There are no messages to share.");
  if (body.messages.length > LIMITS.maxMessages) throw new AccountInputError("That conversation is too long to share.");
  const messages = body.messages.map((entry: unknown): SharedMessage => {
    const message = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    if (message.from !== "customer" && message.from !== "us") throw new AccountInputError("Invalid message.");
    return { from: message.from, at: text(message.at, LIMITS.maxFieldLength, "message time"),
      text: text(message.text, LIMITS.maxMessageLength, "message") };
  });
  const customer = text(body.customer, LIMITS.maxFieldLength, "customer name", true);
  return { id, customer, source, messages, title: text(body.title, LIMITS.maxTitleLength, "title") || customer,
    order: text(body.order, LIMITS.maxFieldLength, "order"), note: text(body.note, LIMITS.maxNoteLength, "note"),
    sharedBy, sharedAt: now.toISOString() };
}

export async function sharedConversations() {
  const mode = process.env.NEXT_PUBLIC_MODE;
  if (!mode) throw new Error("NEXT_PUBLIC_MODE is not set.");
  const { getDb } = await import("../../app/api/db/connect");
  return (await getDb()).collection<SharedConversation>(`shared-conversations-${mode}`);
}
