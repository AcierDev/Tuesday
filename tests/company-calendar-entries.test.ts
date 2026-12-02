import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";

import type { CalendarNote } from "../lib/company-calendar-entries";
import { createCalendarEntryHandlers, type CalendarEntryStore } from "../lib/company-calendar-entries-server";
import { middleware } from "../middleware";

const ENDPOINT = "https://dashboard.example/api/calendar/entries";
const ID = "fd600168-7ff6-4ff7-8da9-630bde6a34bd";
const OTHER_ID = "7cbe6d63-4bca-4a0c-8c70-61d77bd68786";
const CHANGED_AT = "2026-12-02T20:00:00.000Z";
const vacation = {
  id: ID,
  kind: "vacation",
  title: "Winter break",
  notes: "Workshop closed",
  startDate: "2026-12-24",
  endDate: "2027-01-03",
  author: "Akiva",
};

function request(method = "GET", body?: unknown, query = "") {
  return new Request(ENDPOINT + query, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function setup() {
  const revisions: CalendarNote[] = [];
  const store: CalendarEntryStore = {
    list: async () => [...new Map(revisions.map(entry => [entry.id, entry])).values()],
    history: async id => revisions.filter(entry => entry.id === id),
    latest: async id => revisions.findLast(entry => entry.id === id) ?? null,
    first: async id => revisions.find(entry => entry.id === id) ?? null,
    append: async entry => {
      if (revisions.some(saved => saved.id === entry.id && saved.version === entry.version)) {
        return false;
      }
      revisions.push(structuredClone(entry));
      return true;
    },
  };
  const handlers = createCalendarEntryHandlers(async () => store, () => new Date(CHANGED_AT), () => OTHER_ID);
  return { handlers, revisions };
}

test("keeps the full immutable history and lists canceled entries", async () => {
  const { handlers, revisions } = setup();
  const created = await handlers.POST(request("POST", vacation));
  assert.equal(created.status, 201);
  assert.deepEqual((await created.json()).entry, {
    ...vacation, version: 1, action: "created", status: "active", changedAt: CHANGED_AT,
  });

  const updated = await handlers.PATCH(request("PATCH", {
    id: ID, version: 1, action: "update", notes: "A new note", author: "Ruth",
  }));
  assert.equal(updated.status, 200);
  const canceled = await handlers.PATCH(request("PATCH", {
    id: ID, version: 2, action: "cancel", author: "Akiva",
  }));
  assert.equal(canceled.status, 200);
  const list = await handlers.GET(request());
  assert.deepEqual((await list.json()).entries.map((entry: CalendarNote) => entry.status), ["canceled"]);

  const restored = await handlers.PATCH(request("PATCH", {
    id: ID, version: 3, action: "restore", author: "Ruth",
  }));
  assert.equal(restored.status, 200);
  const history = await handlers.GET(request("GET", undefined, "?entryId=" + ID));
  const { history: entries } = await history.json() as { history: CalendarNote[] };
  assert.deepEqual(entries, revisions);
  assert.deepEqual(entries.map(entry => [entry.version, entry.action, entry.author, entry.notes]), [
    [1, "created", "Akiva", "Workshop closed"],
    [2, "updated", "Ruth", "A new note"],
    [3, "canceled", "Akiva", "A new note"],
    [4, "restored", "Ruth", "A new note"],
  ]);
  assert.equal(entries.at(-1)?.status, "active");
});

test("only accepts one concurrent edit and rejects stale or invalid transitions", async () => {
  const { handlers, revisions } = setup();
  await handlers.POST(request("POST", vacation));
  const update = (notes: string) => handlers.PATCH(request("PATCH", {
    id: ID, version: 1, action: "update", notes, author: "Akiva",
  }));
  const responses = await Promise.all([update("First edit"), update("Second edit")]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  assert.equal(revisions.length, 2);
  const stale = await update("Stale");
  assert.equal(stale.status, 409);
  const invalidRestore = await handlers.PATCH(request("PATCH", {
    id: ID, version: 2, action: "restore", author: "Akiva",
  }));
  assert.equal(invalidRestore.status, 409);
  assert.equal(revisions.length, 2);
});

test("create UUIDs can be retried without duplicating or overwriting history", async () => {
  const { handlers, revisions } = setup();
  await handlers.POST(request("POST", vacation));
  await handlers.PATCH(request("PATCH", { id: ID, version: 1, action: "cancel", author: "Akiva" }));
  const retried = await handlers.POST(request("POST", vacation));
  assert.equal(retried.status, 200);
  const replay = (await retried.json()).entry;
  assert.equal(replay.version, 2);
  assert.equal(replay.status, "canceled");
  assert.equal(revisions.length, 2);
  const different = await handlers.POST(request("POST", { ...vacation, title: "Different" }));
  assert.equal(different.status, 409);

  const { id, ...draft } = vacation;
  const generated = await handlers.POST(request("POST", { ...draft, kind: "note", notes: "" }));
  assert.equal(generated.status, 201);
  assert.equal((await generated.json()).entry.id, OTHER_ID);
  assert.equal(revisions.length, 3);
});

test("validates identity, date format, calendar boundaries, range and text", async () => {
  const { handlers, revisions } = setup();
  for (const fields of [
    { id: "bad-id" },
    { startDate: "2026-02-30" },
    { startDate: "2026-2-01" },
    { startDate: "2025-12-31" },
    { endDate: "2030-01-01" },
    { endDate: "2026-12-23" },
    { title: " " },
    { notes: 4 },
    { author: " " },
    { kind: "appointment" },
  ]) {
    const response = await handlers.POST(request("POST", { ...vacation, ...fields }));
    assert.equal(response.status, 400, JSON.stringify(fields));
  }
  assert.equal((await handlers.GET(request("GET", undefined, "?entryId=bad-id"))).status, 400);
  assert.equal((await handlers.GET(request("GET", undefined, "?entryId=" + ID))).status, 404);
  assert.equal(revisions.length, 0);
  assert.equal((await handlers.POST(request("POST", { ...vacation, notes: "x".repeat(20_000) }))).status, 413);
  const range = await handlers.POST(request("POST", {
    ...vacation, startDate: "2026-01-01", endDate: "2029-12-31",
  }));
  assert.equal(range.status, 201);
  const invalidPatch = await handlers.PATCH(request("PATCH", {
    id: ID, version: 1, action: "update", startDate: "2028-02-29", endDate: "2028-02-28", author: "Akiva",
  }));
  assert.equal(invalidPatch.status, 400);
  assert.equal(revisions.length, 1);
});

test("calendar entry endpoints use existing signed site access", async () => {
  for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
    assert.equal((await middleware(new NextRequest(ENDPOINT, { method }))).status, 401);
  }
});
