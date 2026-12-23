import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/api/label-requests/route";
import { DELETE, PATCH } from "../app/api/label-requests/[id]/route";
import { canOpen, EMPLOYEE_DEFAULT_AREAS, type Viewer } from "../lib/accounts/access-map";
import { createAccount } from "../lib/accounts/admin";
import { createAccountToken } from "../lib/accounts/session";
import { memoryAccountStore, setAccountStoreForTests, type AccountStore } from "../lib/accounts/store";
import { setLabelOrderForTests } from "../lib/label-requests/order";
import { buyId, LABEL_REQUEST_LIMITS, readRequestText } from "../lib/label-requests/requests";
import { memoryLabelRequestStore, setLabelRequestStoreForTests } from "../lib/label-requests/store";
import { createAccessToken, SITE_ACCESS_COOKIE } from "../lib/site-access";

const SECRET = "label-request-test-secret";
const PASSWORD = "made-up-password";
const ORDER = { id: "order-1", customerName: "Casey Customer", design: "Tidal", size: "14 x 7" };
let accounts: AccountStore;
let hasLabel = false;
let admin = "";
let worker = "";

const cookie = async (role: "admin" | "employee", username: string) => {
  const account = await createAccount(accounts, { name: username, username, password: PASSWORD, role, ...(role === "admin" ? { areas: [] } : {}) });
  return `${SITE_ACCESS_COOKIE}=${await createAccountToken(account, SECRET)}`;
};
const request = (session: string, method = "GET", body?: unknown, query = "") => new NextRequest(`http://localhost/api/label-requests${query}`,
  { method, headers: { cookie: session }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const ask = (session: string, body: object = {}) => POST(request(session, "POST", { orderId: ORDER.id, kind: "buy", ...body }));
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const move = async (session: string, id: string, action: string) => (await PATCH(request(session, "PATCH", { action }), context(id))).status;
const waiting = async () => (await (await GET(request(admin))).json()).requests as { id: string; kind: string; text: string; by: string }[];

beforeEach(async () => {
  process.env.SITE_ACCESS_SECRET = SECRET;
  accounts = memoryAccountStore();
  setAccountStoreForTests(accounts);
  setLabelRequestStoreForTests(memoryLabelRequestStore());
  hasLabel = false;
  setLabelOrderForTests(async (id) => (id === ORDER.id ? { order: ORDER, hasLabel } : null));
  admin = await cookie("admin", "avery");
  worker = await cookie("employee", "emery");
});

test("an order's label can only be asked for once, even at the same moment", async () => {
  const results = await Promise.all([ask(worker, { text: "Two boxes" }), ask(admin), ask(worker)]);
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 400, 400]);
  assert.equal((await waiting()).length, 1);
});

test("an order that has a label, or doesn't exist, can't get another", async () => {
  hasLabel = true;
  assert.equal((await ask(worker)).status, 400);
  assert.equal((await ask(worker, { orderId: "missing" })).status, 404);
  assert.equal((await waiting()).length, 0);
});

test("only one Mac can take a request, and a stuck one is never sent again", async () => {
  await ask(worker);
  const id = buyId(ORDER.id);
  assert.deepEqual((await Promise.all([move(admin, id, "take"), move(admin, id, "take")])).sort(), [200, 409]);
  assert.equal((await waiting()).length, 0);
  assert.equal(await move(admin, id, "release"), 200);
  assert.equal((await waiting()).length, 1);
  assert.equal(await move(admin, id, "take"), 200);
  assert.equal(await move(admin, id, "sent"), 200);
  assert.equal(await move(admin, id, "release"), 409);
  assert.equal(await move(admin, id, "nonsense"), 400);
});

test("follow-up messages keep who wrote them and need an open request", async () => {
  assert.equal((await ask(worker, { kind: "note", text: "Hello" })).status, 400);
  await ask(worker);
  assert.equal((await ask(worker, { kind: "note", text: "  " })).status, 400);
  assert.equal((await ask(worker, { kind: "note", text: "Ship Friday" })).status, 201);
  assert.deepEqual((await waiting()).map(({ kind, text, by }) => [kind, text, by]), [["buy", "", "emery"], ["note", "Ship Friday", "emery"]]);
});

test("employees can take back only a request nobody picked up; an admin can clear any", async () => {
  await ask(worker);
  assert.equal((await DELETE(request(worker, "DELETE"), context(ORDER.id))).status, 200);
  assert.equal((await ask(worker)).status, 201);
  await move(admin, buyId(ORDER.id), "take");
  assert.equal((await DELETE(request(worker, "DELETE"), context(ORDER.id))).status, 400);
  assert.equal((await DELETE(request(admin, "DELETE"), context(ORDER.id))).status, 200);
  assert.equal((await ask(worker)).status, 201);
});

test("the site password and employees without the button can't ask, and employees can't deliver", async () => {
  const shared = `${SITE_ACCESS_COOKIE}=${await createAccessToken(SECRET)}`;
  assert.equal((await ask(shared)).status, 403);
  assert.equal(canOpen({ kind: "shared" }, "/api/label-requests", "POST"), false);
  const viewer = (areas: typeof EMPLOYEE_DEFAULT_AREAS): Viewer => ({ kind: "account", id: "e", name: "E", username: "e", role: "employee", areas });
  assert.equal(canOpen(viewer(EMPLOYEE_DEFAULT_AREAS), "/api/label-requests", "POST"), true);
  assert.equal(canOpen(viewer(EMPLOYEE_DEFAULT_AREAS.filter((area) => area !== "request-labels")), "/api/label-requests", "POST"), false);
  await ask(worker);
  assert.equal((await GET(request(worker))).status, 403);
  assert.equal(await move(worker, buyId(ORDER.id), "take"), 403);
  assert.equal((await GET(request(worker, "GET", undefined, `?orderId=${ORDER.id}`))).status, 200);
});

test("instructions lose hidden characters and have a limit", () => {
  assert.equal(readRequestText(" Two\u202e boxes\u0000 \r\nFriday "), "Two  boxes\nFriday");
  assert.equal(readRequestText(undefined), "");
  assert.throws(() => readRequestText("a".repeat(LABEL_REQUEST_LIMITS.maxTextLength + 1)));
  assert.throws(() => readRequestText(5));
});
