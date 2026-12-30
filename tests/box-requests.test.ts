import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { DELETE, PATCH } from "../app/api/box-requests/[id]/route";
import { GET as seePicture, PUT as putPicture } from "../app/api/box-requests/[id]/picture/route";
import { GET, POST } from "../app/api/box-requests/route";
import { canOpen, EMPLOYEE_DEFAULT_AREAS, type Viewer } from "../lib/accounts/access-map";
import { createAccount } from "../lib/accounts/admin";
import { createAccountToken } from "../lib/accounts/session";
import { memoryAccountStore, setAccountStoreForTests, type AccountStore } from "../lib/accounts/store";
import { BOX_REQUEST_LIMITS, type BoxRequest } from "../lib/box-requests/requests";
import { memoryBoxRequestStore, setBoxRequestStoreForTests } from "../lib/box-requests/store";
import { createAccessToken, SITE_ACCESS_COOKIE } from "../lib/site-access";

const SECRET = "box-request-test-secret";
let accounts: AccountStore;
let admin = "";
let worker = "";
let other = "";
const cookie = async (role: "admin" | "employee", username: string) => {
  const account = await createAccount(accounts, { name: username, username, password: "made-up-password", role, ...(role === "admin" ? { areas: [] } : {}) });
  return `${SITE_ACCESS_COOKIE}=${await createAccountToken(account, SECRET)}`;
};
const request = (session: string, method = "GET", body?: unknown, query = "") => new NextRequest(`http://localhost/api/box-requests${query}`,
  { method, headers: { cookie: session }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const ask = (session: string, body: object = {}) => POST(request(session, "POST", { id: randomUUID(), size: "24 x 12", quantity: 4, ...body }));
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const move = async (session: string, id: string, action: string) => (await PATCH(request(session, "PATCH", { action }), context(id))).status;
const cancel = async (session: string, id: string) => (await DELETE(request(session, "DELETE"), context(id))).status;
const list = async (query = "?waiting=1") => (await (await GET(request(admin, "GET", undefined, query))).json()).requests as BoxRequest[];
const some = async (query?: string) => {
  const rows = await list(query);
  assert.ok(rows[0]);
  return rows as [BoxRequest, ...BoxRequest[]];
};

beforeEach(async () => {
  process.env.SITE_ACCESS_SECRET = SECRET;
  setAccountStoreForTests((accounts = memoryAccountStore()));
  setBoxRequestStoreForTests(memoryBoxRequestStore());
  [admin, worker, other] = [await cookie("admin", "avery"), await cookie("employee", "emery"), await cookie("employee", "ellis")];
});

test("a request keeps who asked, and trying again doesn't ask twice", async () => {
  const id = randomUUID();
  assert.deepEqual([(await ask(worker, { id, text: "Low" })).status, (await ask(worker, { id, text: "Low" })).status], [201, 201]);
  assert.deepEqual((await list()).map(({ size, quantity, text, by }) => [size, quantity, text, by]), [["24 x 12", 4, "Low", "emery"]]);
  assert.equal((await ask(other, { id })).status, 400);
});

test("sizes, counts and ids are checked", async () => {
  for (const bad of [{ size: "" }, { size: "a".repeat(41) }, { quantity: 0 }, { quantity: 1.5 }, { quantity: "4" }, { quantity: BOX_REQUEST_LIMITS.maxQuantity + 1 }, { id: "x" }, { text: 5 }]) {
    assert.equal((await ask(worker, bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await list("")).length, 0);
});

test("one person can't flood the chat", async () => {
  for (let i = 0; i < BOX_REQUEST_LIMITS.maxPerDay; i++) assert.equal((await ask(worker)).status, 201);
  assert.equal((await ask(worker)).status, 400);
  assert.equal((await ask(other)).status, 201);
});

test("only one Mac sends a request, once", async () => {
  await ask(worker);
  const [{ id }] = await some();
  assert.deepEqual((await Promise.all([move(admin, id, "take"), move(admin, id, "take")])).sort(), [200, 409]);
  assert.equal((await list()).length, 0);
  assert.equal(await move(admin, id, "sent"), 200);
  assert.equal(await move(admin, id, "release"), 409);
  assert.equal(await move(admin, id, "constructor"), 400);
  assert.equal((await some(""))[0].state, "sent");
});

test("people take back only their own request, and only before it is picked up", async () => {
  await ask(worker);
  const [{ id }] = await some();
  assert.equal(await cancel(other, id), 404);
  assert.equal(await cancel(worker, id), 200);
  await ask(worker);
  const [next] = await some();
  await move(admin, next.id, "take");
  assert.equal(await cancel(worker, next.id), 400);
});

test("the site password can't ask, and employees can't deliver", async () => {
  const shared = `${SITE_ACCESS_COOKIE}=${await createAccessToken(SECRET)}`;
  assert.equal((await ask(shared)).status, 403);
  assert.equal(canOpen({ kind: "shared" }, "/api/box-requests", "POST"), false);
  const viewer = (areas: typeof EMPLOYEE_DEFAULT_AREAS): Viewer => ({ kind: "account", id: "e", name: "E", username: "e", role: "employee", areas });
  assert.equal(canOpen(viewer(EMPLOYEE_DEFAULT_AREAS), "/api/box-requests", "POST"), true);
  assert.equal(canOpen(viewer(EMPLOYEE_DEFAULT_AREAS.filter((area) => area !== "request-boxes")), "/api/box-requests", "POST"), false);
  await ask(worker);
  assert.equal((await GET(request(worker, "GET", undefined, "?waiting=1"))).status, 403);
  assert.equal(await move(worker, (await some())[0].id, "take"), 403);
  assert.equal((await GET(request(worker))).status, 200);
});

const RESULT = { kind: "done", text: "Plan ready.\nTwo folds.", sheets: 2, buy: "Tape", at: "2026-12-29T20:00:00Z" };
const report = async (session: string, id: string, result: object = {}) => (await PATCH(request(session, "PATCH", { action: "report", result: { ...RESULT, ...result } }), context(id))).status;
const upload = async (session: string, id: string, bytes: number[] | Uint8Array, at = RESULT.at) => (await putPicture(new NextRequest(`http://localhost/api/box-requests/${id}/picture?at=${encodeURIComponent(at)}`,
  { method: "PUT", headers: { cookie: session }, body: new Uint8Array(bytes) }), context(id))).status;
const look = (session: string, id: string) => seePicture(request(session), context(id));
const PICTURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
const taken = async () => { const id = randomUUID(); await ask(worker, { id }); await move(admin, id, "take"); return id; };

test("a result goes back to the request, newest first wins, and repeats change nothing", async () => {
  const id = await taken();
  assert.equal(await report(admin, id), 200);
  const [saved] = await some("");
  assert.deepEqual([saved.state, saved.result], ["sent", { ...RESULT, picture: false, at: "2026-12-29T20:00:00.000Z" }]);
  assert.equal(await report(admin, id, { text: "Same time" }), 200);
  assert.equal((await some(""))[0].result?.text, RESULT.text);
  assert.equal(await report(admin, id, { at: "2026-12-29T19:00:00Z" }), 409);
  assert.equal(await report(admin, id, { kind: "question", text: "Which paper?", sheets: null, buy: "", at: "2026-12-29T21:00:00Z" }), 200);
  assert.equal((await some(""))[0].result?.kind, "question");
});

test("results come only from an admin's Mac, for a request it took, and are checked", async () => {
  const id = await taken(), waiting = randomUUID();
  assert.equal(await report(worker, id), 403);
  assert.equal(await report(admin, randomUUID()), 404);
  await ask(worker, { id: waiting });
  assert.equal(await report(admin, waiting), 409);
  for (const bad of [{ kind: "made" }, { text: " " }, { text: "a".repeat(2001) }, { sheets: 1.5 }, { sheets: 1000 }, { buy: "a".repeat(301) }, { at: "soon" }, { at: "2999-01-01T00:00:00Z" }]) assert.equal(await report(admin, id, bad), 400, JSON.stringify(bad));
});

test("the plan's picture belongs to its result, and only people with the button see it", async () => {
  const id = await taken();
  assert.equal(await upload(admin, id, PICTURE), 409);
  await report(admin, id);
  assert.equal(await upload(worker, id, PICTURE), 403);
  assert.equal(await upload(admin, id, [...Buffer.from("<svg onload=1>")]), 415);
  assert.equal(await upload(admin, id, new Uint8Array(BOX_REQUEST_LIMITS.maxPictureBytes + 1)), 413);
  assert.equal(await upload(admin, randomUUID(), PICTURE), 404);
  assert.equal(await upload(admin, id, PICTURE), 200);
  assert.equal((await some(""))[0].result?.picture, true);
  const seen = await look(worker, id);
  assert.deepEqual([seen.status, seen.headers.get("content-type"), [...new Uint8Array(await seen.arrayBuffer())]], [200, "image/png", PICTURE]);
  const without = await createAccount(accounts, { name: "none", username: "none", password: "made-up-password", role: "employee", areas: ["orders"] });
  assert.equal((await look(`${SITE_ACCESS_COOKIE}=${await createAccountToken(without, SECRET)}`, id)).status, 403);
  assert.equal((await look("", id)).status, 403);
  await report(admin, id, { at: "2026-12-29T22:00:00Z" });
  assert.equal((await look(worker, id)).status, 404);
  assert.equal((await some(""))[0].result?.picture, false);
});
