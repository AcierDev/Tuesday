import { randomUUID } from "node:crypto";
import { MongoServerError, type Db, type MongoClient } from "mongodb";
import { companyCalendar } from "./company-calendar";
import type { CalendarNote } from "./company-calendar-entries";

type EntryFields = Pick<CalendarNote, "kind" | "title" | "notes" | "startDate" | "endDate">;

export type CalendarEntryStore = {
  list: () => Promise<CalendarNote[]>;
  history: (id: string) => Promise<CalendarNote[]>;
  latest: (id: string) => Promise<CalendarNote | null>;
  first: (id: string) => Promise<CalendarNote | null>;
  append: (entry: CalendarNote) => Promise<boolean>;
};

const uniqueIndexes = new WeakMap<MongoClient, Promise<string>>();

export function createCalendarEntryStore(db: Db): CalendarEntryStore {
  const collection = db.collection<CalendarNote>(
    `company-calendar-entries-${process.env.NEXT_PUBLIC_MODE}`
  );
  const publicFields = { _id: 0 };
  return {
    list: () => collection.aggregate<CalendarNote>([
      { $sort: { id: 1, version: -1 } },
      { $group: { _id: "$id", entry: { $first: "$$ROOT" } } },
      { $replaceWith: "$entry" },
      { $sort: { startDate: 1, title: 1, id: 1 } },
      { $project: publicFields },
    ]).toArray(),
    history: (id) => collection.find({ id }, { projection: publicFields }).sort({ version: 1 }).toArray(),
    latest: (id) => collection.findOne({ id }, { projection: publicFields, sort: { version: -1 } }),
    first: (id) => collection.findOne({ id, version: 1 }, { projection: publicFields }),
    append: async (entry) => {
      let index = uniqueIndexes.get(db.client);
      if (!index) {
        index = collection.createIndex({ id: 1, version: -1 }, { unique: true }).catch(error => {
          uniqueIndexes.delete(db.client);
          throw error;
        });
        uniqueIndexes.set(db.client, index);
      }
      await index;
      try {
        await collection.insertOne({ ...entry });
        return true;
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000) return false;
        throw error;
      }
    },
  };
}

class CalendarInputError extends Error {}
class CalendarBodySizeError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const TITLE_LIMIT = 120;
const NOTES_LIMIT = 2_000;
const AUTHOR_LIMIT = 80;
const MAX_BODY_BYTES = 16_384;

function parseId(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new CalendarInputError("A valid calendar entry ID is required.");
  }
  return value.toLowerCase();
}

function readText(value: unknown, name: string, limit: number, multiline = false): string {
  const text = typeof value === "string" ? value.trim() : null;
  if (text === null || text.length > limit || (!multiline && (!text || /[\r\n]/.test(text)))) {
    throw new CalendarInputError(`${name} must be ${multiline ? "text up to" : "between 1 and"} ${limit} characters.`);
  }
  return text;
}

function readDay(value: unknown): string {
  const error = `Dates must be valid YYYY-MM-DD dates from ${companyCalendar.start} through ${companyCalendar.end}.`;
  if (typeof value !== "string" || !DAY_KEY.test(value) ||
      value < companyCalendar.start || value > companyCalendar.end) {
    throw new CalendarInputError(error);
  }
  const day = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) {
    throw new CalendarInputError(error);
  }
  return value;
}

function readFields(input: Record<string, unknown>, previous?: EntryFields): EntryFields {
  const kind = input.kind === undefined ? previous?.kind : input.kind;
  if (kind !== "vacation" && kind !== "note") {
    throw new CalendarInputError("Type must be vacation or note.");
  }
  const title = readText(input.title === undefined ? previous?.title : input.title, "Title", TITLE_LIMIT);
  const notes = readText(input.notes === undefined ? previous?.notes ?? "" : input.notes, "Notes", NOTES_LIMIT, true);
  const startDate = readDay(input.startDate === undefined ? previous?.startDate : input.startDate);
  const endDate = readDay(input.endDate === undefined ? previous?.endDate : input.endDate);
  if (startDate > endDate) throw new CalendarInputError("End date must be on or after the start date.");
  return { kind, title, notes, startDate, endDate };
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    throw new CalendarBodySizeError();
  }
  const reader = request.body?.getReader();
  if (!reader) throw new CalendarInputError("A JSON object is required.");
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new CalendarBodySizeError();
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  let body: unknown;
  try {
    body = JSON.parse(text + decoder.decode());
  } catch {
    throw new CalendarInputError("A JSON object is required.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new CalendarInputError("A JSON object is required.");
  }
  return body as Record<string, unknown>;
}

function response(body: object, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function conflict(): Response {
  return response({ error: "This entry has changed. Reload it before trying again." }, 409);
}

function notFound(): Response {
  return response({ error: "Calendar entry not found." }, 404);
}

function matchesOriginal(first: CalendarNote, draft: CalendarNote): boolean {
  return first.kind === draft.kind &&
    first.title === draft.title &&
    first.notes === draft.notes &&
    first.startDate === draft.startDate &&
    first.endDate === draft.endDate &&
    first.author === draft.author;
}

export function createCalendarEntryHandlers(
  getStore: () => Promise<CalendarEntryStore>,
  now = () => new Date(),
  createId: () => string = randomUUID
) {
  const handle = (fn: (request: Request) => Promise<Response>) => async (request: Request) => {
    try {
      return await fn(request);
    } catch (error) {
      if (error instanceof CalendarInputError) return response({ error: error.message }, 400);
      if (error instanceof CalendarBodySizeError) return response({ error: "Calendar entry is too large." }, 413);
      console.error("Calendar entry request failed", error);
      return response({ error: "Could not access calendar entries." }, 500);
    }
  };

  return {
    GET: handle(async (request) => {
      const queryId = new URL(request.url).searchParams.get("entryId");
      if (queryId === null) return response({ entries: await (await getStore()).list() });

      const id = parseId(queryId);
      const history = await (await getStore()).history(id);
      return history.length ? response({ history }) : notFound();
    }),
    POST: handle(async (request) => {
      const body = await readBody(request);
      const entry: CalendarNote = {
        ...readFields(body),
        id: body.id === undefined ? createId() : parseId(body.id),
        version: 1,
        action: "created",
        status: "active",
        author: readText(body.author, "Name", AUTHOR_LIMIT),
        changedAt: now().toISOString(),
      };
      const store = await getStore();
      if (await store.append(entry)) return response({ entry }, 201);

      const first = await store.first(entry.id);
      if (!first || !matchesOriginal(first, entry)) return conflict();
      const latest = await store.latest(entry.id);
      return response({ entry: latest ?? first });
    }),
    PATCH: handle(async (request) => {
      const body = await readBody(request);
      const id = parseId(body.id);
      const { version, action } = body;
      if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
        throw new CalendarInputError("A positive calendar entry version is required.");
      }
      if (action !== "update" && action !== "cancel" && action !== "restore") {
        throw new CalendarInputError("Action must be update, cancel, or restore.");
      }
      const author = readText(body.author, "Name", AUTHOR_LIMIT);
      const store = await getStore();
      const current = await store.latest(id);
      if (!current) return notFound();
      if (current.version !== version) return conflict();
      if (action === "restore" ? current.status !== "canceled" : current.status !== "active") {
        return response({ error: "That action does not apply to this entry's current status." }, 409);
      }

      const fields = readFields(action === "update" ? body : {}, current);
      const entry: CalendarNote = {
        ...fields,
        id,
        version: version + 1,
        action: action === "update" ? "updated" : action === "cancel" ? "canceled" : "restored",
        status: action === "cancel" ? "canceled" : "active",
        author,
        changedAt: now().toISOString(),
      };
      return await store.append(entry) ? response({ entry }) : conflict();
    }),
  };
}
