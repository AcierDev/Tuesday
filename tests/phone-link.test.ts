import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { unstable_doesMiddlewareMatch as covers } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { DELETE as cancel } from "../app/api/phone-link/commands/[id]/route";
import { POST as ask } from "../app/api/phone-link/commands/route";
import { GET as readFile, PUT as saveFile } from "../app/api/phone-link/files/[id]/route";
import { POST as mac } from "../app/api/phone-link/mac/route";
import { DELETE as disconnect, GET as read } from "../app/api/phone-link/route";
import { config as middleware } from "../middleware";
import { PATCH as changeAccount } from "../app/api/accounts/[id]/route";
import { GET as staff } from "../app/api/phone-link/staff/route";
import { AREAS, canOpen, EMPLOYEE_DEFAULT_AREAS, EVERYTHING } from "../lib/accounts/access-map";
import { createAccount } from "../lib/accounts/admin";
import { createAccountToken } from "../lib/accounts/session";
import { memoryAccountStore, setAccountStoreForTests, type AccountStore } from "../lib/accounts/store";
import { PHONE_LINK_LIMITS } from "../lib/phone-link/config";
import { generateKeyPairSync, verify } from "node:crypto";
import { GET as news } from "../app/api/phone-link/news/route";
import { POST as addPhone } from "../app/api/phone-link/device/route";
import { alertPhones, makePass, pushSettings } from "../lib/phone-link/push";
import { syncMac } from "../lib/phone-link/link";
import { memoryPhoneLinkStore, phoneLinkStore, setPhoneLinkStoreForTests } from "../lib/phone-link/store";
import { createAccessToken, SITE_ACCESS_COOKIE } from "../lib/site-access";

const SECRET = "phone-link-test-secret";
const PASSWORD = "made-up-password";
const GENERATION = "a".repeat(32);
const id = (n: number) => n.toString(16).padStart(32, "0");
let accounts: AccountStore;
let owner = "";
let other = "";
let worker = "";

const cookie = async (role: "admin" | "employee", username: string) => {
  const account = await createAccount(accounts, { name: username, username, password: PASSWORD, role });
  return `${SITE_ACCESS_COOKIE}=${await createAccountToken(account, SECRET)}`;
};
const request = (session: string, path = "", method = "GET", body?: unknown) => new NextRequest(`http://localhost/api/phone-link${path}`,
  { method, headers: { cookie: session }, ...(body === undefined ? {} : { body: body instanceof Uint8Array ? body as BodyInit : JSON.stringify(body) }) });
const context = (one: string) => ({ params: Promise.resolve({ id: one }) });
const sync = async (session: string, body: object = {}) => mac(request(session, "/mac", "POST", { generation: GENERATION, ...body }));
const see = async (session: string, since = 0) => (await read(request(session, `?since=${since}`))).json();
const send = (session: string, one: string, generation = GENERATION) => ask(request(session, "/commands", "POST", { id: one, generation, data: "c2VhbGVk" }));

beforeEach(async () => {
  process.env.SITE_ACCESS_SECRET = SECRET;
  accounts = memoryAccountStore();
  setAccountStoreForTests(accounts);
  setPhoneLinkStoreForTests(memoryPhoneLinkStore());
  owner = await cookie("admin", "avery");
  other = await cookie("admin", "olive");
  worker = await cookie("employee", "emery");
});

test("only a named admin gets in, never an employee, the site password or a stranger", async () => {
  await sync(owner, { fresh: true, items: [{ id: id(1), data: "QUJD" }] });
  const shared = `${SITE_ACCESS_COOKIE}=${await createAccessToken(SECRET)}`;
  for (const session of [worker, shared, ""]) {
    assert.equal((await read(request(session))).status, 403);
    assert.equal((await sync(session)).status, 403);
    assert.equal((await send(session, id(9))).status, 403);
    assert.equal((await disconnect(request(session, "", "DELETE"))).status, 403);
    assert.equal((await readFile(request(session, `/files/${id(1)}`), context(id(1)))).status, 403);
    assert.equal((await saveFile(request(session, `/files/${id(1)}`, "PUT", new Uint8Array([1])), context(id(1)))).status, 403);
    assert.equal((await cancel(request(session, `/commands/${id(1)}`, "DELETE"), context(id(1)))).status, 403);
  }
  assert.equal(canOpen({ kind: "shared" }, "/api/phone-link/mac", "POST"), false);
});

test("an admin never sees another admin's mail or requests", async () => {
  await sync(owner, { fresh: true, items: [{ id: id(1), data: "QUJD" }] });
  await saveFile(request(owner, `/files/${id(1)}`, "PUT", new Uint8Array([1, 2])), context(id(1)));
  await send(owner, id(5));
  assert.deepEqual((await see(other)).items, []);
  assert.equal((await readFile(request(other, `/files/${id(1)}`), context(id(1)))).status, 404);
  const theirs = await (await sync(other, { fresh: true })).json();
  assert.deepEqual(theirs.commands, []);
  assert.equal((await (await cancel(request(other, `/commands/${id(5)}`, "DELETE"), context(id(5)))).json()).ok, false);
  await disconnect(request(other, "", "DELETE"));
  assert.equal((await see(owner)).items.length, 1);
});

test("a phone gets only what changed since it last looked", async () => {
  await sync(owner, { fresh: true, items: [{ id: id(1), data: "QUJD" }, { id: id(2), data: "REVG" }] });
  const first = await see(owner);
  assert.equal(first.items.length, 2);
  await sync(owner, { items: [{ id: id(2), data: null }] });
  const next = await see(owner, first.rev);
  assert.deepEqual(next.items.map((item: { id: string; data: string | null }) => [item.id, item.data]), [[id(2), null]]);
  assert.deepEqual((await see(owner, next.rev)).items, []);
});

test("the Mac gets each request once, even when two ask at the same moment", async () => {
  await sync(owner, { fresh: true });
  assert.equal((await send(owner, id(5))).status, 201);
  assert.equal((await send(owner, id(5))).status, 201);
  const answers = await Promise.all([sync(owner), sync(owner), sync(owner)]);
  const taken = (await Promise.all(answers.map((one) => one.json()))).flatMap((one) => one.commands);
  assert.equal(taken.length, 1);
  assert.equal((await send(owner, id(5))).status, 201);
  assert.deepEqual((await (await sync(owner)).json()).commands, []);
  assert.equal((await see(owner)).commands[0].state, "taken");
  await sync(owner, { results: [{ id: id(5), data: "T0s=" }] });
  const [done] = (await see(owner)).commands;
  assert.deepEqual([done.state, done.result], ["done", "T0s="]);
  assert.equal("data" in done, false);
});

test("a request can be taken back until the Mac has it", async () => {
  await sync(owner, { fresh: true });
  await send(owner, id(5));
  await send(owner, id(6));
  assert.equal((await (await cancel(request(owner, `/commands/${id(5)}`, "DELETE"), context(id(5)))).json()).ok, true);
  assert.deepEqual((await (await sync(owner)).json()).commands.map((one: { id: string }) => one.id), [id(6)]);
  assert.equal((await (await cancel(request(owner, `/commands/${id(6)}`, "DELETE"), context(id(6)))).json()).ok, false);
});

test("connecting again removes the old copy, and an old phone or Mac is refused", async () => {
  await sync(owner, { fresh: true, items: [{ id: id(1), data: "QUJD" }] });
  await send(owner, id(5));
  const next = "b".repeat(32);
  assert.equal((await sync(owner, { generation: next })).status, 409);
  assert.equal((await sync(owner, { generation: next, fresh: true })).status, 200);
  const now = await see(owner);
  assert.deepEqual([now.generation, now.items.length, now.commands.length], [next, 0, 0]);
  assert.equal((await send(owner, id(7))).status, 400);
  assert.equal((await sync(owner)).status, 409);
  await disconnect(request(owner, "", "DELETE"));
  assert.equal((await see(owner)).generation, null);
});

test("files come back the same, and bad or oversized input is refused", async () => {
  await sync(owner, { fresh: true });
  const bytes = new Uint8Array([0, 255, 7, 128]);
  assert.equal((await saveFile(request(owner, `/files/${id(1)}`, "PUT", bytes), context(id(1)))).status, 200);
  assert.equal((await (await readFile(request(owner, `/files/${id(1)}`), context(id(1)))).json()).data, Buffer.from(bytes).toString("base64"));
  await sync(owner, { dropFiles: [id(1)] });
  assert.equal((await readFile(request(owner, `/files/${id(1)}`), context(id(1)))).status, 404);
  assert.equal((await sync(owner, { items: [{ id: "Jane Customer", data: "QUJD" }] })).status, 400);
  assert.equal((await sync(owner, { items: [{ id: id(1), data: "Hello Jane!" }] })).status, 400);
  assert.equal((await send(owner, "../x")).status, 400);
  assert.equal((await ask(request(owner, "/commands", "POST", { id: id(3), generation: GENERATION, data: "A".repeat(PHONE_LINK_LIMITS.maxCommandLength + 5000) }))).status, 413);
});

test("finished requests are cleared after a while, and the check-in isn't saved on every sync", async () => {
  const store = phoneLinkStore();
  const at = (ms: number) => new Date(Date.parse("2026-12-23T20:00:00Z") + ms);
  await syncMac(store, "me", { generation: GENERATION, fresh: true }, at(0));
  await syncMac(store, "me", { generation: GENERATION }, at(1_000));
  assert.equal((await store.meta("me"))?.macSeenAt, at(0).toISOString());
  await store.addCommand("me", { id: id(1), generation: GENERATION, data: "QQ==", state: "done", at: at(0).toISOString(), stateAt: at(0).toISOString(), result: null });
  await syncMac(store, "me", { generation: GENERATION }, at(PHONE_LINK_LIMITS.keepResultsMs + 1_000));
  assert.deepEqual(await store.commands("me", 10), []);
});

test("the background check says when a message arrived, and only to its owner", async () => {
  await sync(owner, { fresh: true });
  const check = async (session: string) => (await news(request(session, "/news"))).json();
  assert.equal((await check(owner)).newsAt, null);
  await syncMac(phoneLinkStore(), (await accounts.findByUsername("avery"))!.id, { generation: GENERATION, news: true }, new Date("2026-12-23T10:00:00Z"));
  assert.equal((await check(owner)).newsAt, "2026-12-23T10:00:00.000Z");
  await sync(owner, { items: [{ id: id(1), data: "QUJD" }] });
  assert.equal((await check(owner)).newsAt, "2026-12-23T10:00:00.000Z", "a changed draft is not news");
  assert.equal((await see(owner)).newsAt, "2026-12-23T10:00:00.000Z");
  assert.equal((await check(other)).newsAt, null);
  assert.equal((await news(request(worker, "/news"))).status, 403);
});

test("iPhones are signed up by their owner, alerted without details, and dropped when gone", async () => {
  await sync(owner, { fresh: true });
  const token = "ab".repeat(32), store = phoneLinkStore(), who = (await accounts.findByUsername("avery"))!.id;
  const add = (session: string, body: object) => addPhone(request(session, "/device", "POST", body));
  assert.equal((await add(worker, { token, generation: GENERATION })).status, 403);
  assert.equal((await add(owner, { token: "nope", generation: GENERATION })).status, 400);
  assert.equal((await add(other, { token, generation: GENERATION })).status, 400);
  assert.deepEqual(await (await add(owner, { token, generation: GENERATION, test: true })).json(), { push: false });
  const settings = { key: "k", keyId: "i", team: "t" }, seen: unknown[] = [];
  await alertPhones(store, who, settings, async (device) => { seen.push(device.token, device.test); return { status: 200, reason: "" }; });
  assert.deepEqual(seen, [token, true]);
  await alertPhones(store, who, settings, async () => { throw new Error("offline"); });
  assert.equal((await store.devices(who)).length, 1);
  await alertPhones(store, who, settings, async () => ({ status: 410, reason: "Unregistered" }));
  assert.equal((await store.devices(who)).length, 0);
});

test("the pass for Apple is signed with the key", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const key = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const settings = pushSettings({ APNS_KEY: key.replace(/\n/g, "\\n"), APNS_KEY_ID: "KEY", APNS_TEAM_ID: "TEAM" })!;
  const [head, body, signed] = makePass(settings, 5_000).split(".") as [string, string, string];
  assert.deepEqual(JSON.parse(Buffer.from(body, "base64url").toString()), { iss: "TEAM", iat: 5 });
  assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signed, "base64url")));
  assert.equal(pushSettings({}), null);
});

test("uploads skip the middleware, which cuts off large ones, and nothing else does", async () => {
  const covered = (path: string) => covers({ config: middleware, url: path });
  for (const path of ["/mac", "/commands", `/commands/${"a".repeat(32)}`, `/files/${"a".repeat(32)}`, "/device"]) assert.equal(covered(`/api/phone-link${path}`), false, path);
  for (const path of ["/api/phone-link", "/api/phone-link/news", "/api/phone-link/machine", "/api/phone-link-mac", "/api/items", "/api/accounts", "/dashboard", "/access"]) assert.equal(covered(path), true, path);
  // These check for a signed-in admin without its help.
  const nobody = "", id = { params: Promise.resolve({ id: "a".repeat(32) }) };
  for (const who of [nobody, worker]) {
    const refused = [await mac(request(who, "/mac", "POST", {})), await ask(request(who, "/commands", "POST", {})), await cancel(request(who, "/commands/x", "DELETE"), id),
      await readFile(request(who, "/files/x"), id), await saveFile(request(who, "/files/x", "PUT", {}), id), await addPhone(request(who, "/device", "POST", {}))];
    assert.deepEqual(refused.map((one) => one.status), refused.map(() => 403));
  }
});

const accountOf = async (username: string) => (await accounts.findByUsername(username))!.id;
const allow = async (username: string, areas: string[], more: object = {}) => changeAccount(
  new NextRequest("http://localhost/api/accounts/x", { method: "PATCH", headers: { cookie: owner }, body: JSON.stringify({ areas, ...more }) }), context(await accountOf(username)));
const fill = async (who: string, body: object = {}, session = owner) => mac(request(session, `/mac?for=${who}`, "POST", { generation: GENERATION, ...body }));
const COPY = [{ id: id(1), data: "QUJD", area: "mac-inbox" }, { id: id(2), data: "REVG", area: "mac-tasks" }];
const items = async (session: string, since = 0) => ((await see(session, since)).items as { id: string; data: string | null }[]).map((one) => [one.id, one.data]);

test("an employee reads only their own copy, and only the sections that are on", async () => {
  const second = await cookie("employee", "sam"), emery = await accountOf("emery"), sam = await accountOf("sam");
  await allow("emery", ["mac-inbox", "mac-tasks"]);
  await allow("sam", ["mac-tasks"]);
  await sync(owner, { fresh: true, items: [{ id: id(7), data: "T1dO" }] });
  const answer = await (await fill(emery, { fresh: true, items: COPY })).json();
  assert.deepEqual([answer.ok, answer.areas, answer.reset], [true, ["mac-inbox", "mac-tasks"], ""]);
  await fill(sam, { fresh: true, items: COPY });
  assert.deepEqual(await items(worker), [[id(1), "QUJD"], [id(2), "REVG"]]);
  assert.deepEqual((await items(second)).filter(([, data]) => data), [[id(2), "REVG"]], "a section that is off is never kept");
  // Asking for someone else's copy changes nothing.
  assert.deepEqual((await (await read(request(second, `?since=0&for=${emery}`))).json()).items.filter((one: { data: string | null }) => one.data).length, 1);
  await saveFile(request(owner, `/files/${id(3)}?for=${emery}&area=mac-inbox`, "PUT", new Uint8Array([1])), context(id(3)));
  assert.equal((await readFile(request(worker, `/files/${id(3)}`), context(id(3)))).status, 200);
  assert.equal((await readFile(request(second, `/files/${id(3)}?for=${emery}`), context(id(3)))).status, 404);
  assert.equal((await saveFile(request(owner, `/files/${id(4)}?for=${sam}&area=mac-inbox`, "PUT", new Uint8Array([1])), context(id(4)))).status, 404);
  assert.deepEqual(await items(owner), [[id(7), "T1dO"]], "the owner's copy is untouched");
  // Requests land in that person's own box.
  assert.equal((await send(worker, id(5))).status, 201);
  assert.deepEqual((await (await fill(sam)).json()).commands, []);
  assert.equal((await (await sync(owner)).json()).commands.length, 0);
  assert.equal((await (await fill(emery)).json()).commands.length, 1);
});

test("employees never reach what the Mac calls", async () => {
  await allow("emery", ["mac-inbox"]);
  const emery = await accountOf("emery");
  for (const path of ["", `?for=${emery}`]) {
    assert.equal((await mac(request(worker, `/mac${path}`, "POST", { generation: GENERATION, fresh: true }))).status, 403);
    assert.equal((await disconnect(request(worker, path, "DELETE"))).status, 403);
    assert.equal((await saveFile(request(worker, `/files/${id(1)}${path}`, "PUT", new Uint8Array([1])), context(id(1)))).status, 403);
  }
  assert.equal((await staff(request(worker, "/staff"))).status, 403);
  const viewer = { kind: "account", id: "e", name: "E", username: "e", role: "employee", areas: ["mac-inbox"] } as const;
  const may = (path: string, method: string) => canOpen({ ...viewer, areas: [...viewer.areas] }, path, method);
  assert.deepEqual([may("/api/phone-link", "GET"), may("/api/phone-link/commands", "POST"), may("/api/phone-link/files/aa", "GET")], [true, true, true]);
  assert.deepEqual([may("/api/phone-link", "DELETE"), may("/api/phone-link/mac", "POST"), may("/api/phone-link/staff", "GET"), may("/api/phone-link/files/aa", "PUT")], [false, false, false, false]);
});

test("switching a section off deletes it here at once, and off and on again asks the Mac for everything", async () => {
  await allow("emery", ["mac-inbox", "mac-tasks"]);
  const emery = await accountOf("emery");
  await fill(emery, { fresh: true, items: COPY });
  await saveFile(request(owner, `/files/${id(3)}?for=${emery}&area=mac-inbox`, "PUT", new Uint8Array([1])), context(id(3)));
  const { rev } = await see(worker);
  await allow("emery", ["mac-tasks"]);
  assert.deepEqual(await items(worker, rev), [[id(1), null]], "the computer is told to remove it");
  assert.equal(await phoneLinkStore().file(emery, id(3)), null);
  await allow("emery", ["mac-inbox", "mac-tasks"]);
  const { reset, areas } = await (await fill(emery)).json();
  assert.ok(reset);
  assert.deepEqual(areas, ["mac-inbox", "mac-tasks"]);
  assert.equal((await (await fill(emery)).json()).reset, reset, "it stays the same until the next removal");
});

test("losing every section, being paused or removed wipes the copy, and the Mac is told why", async () => {
  const emery = await accountOf("emery"), store = phoneLinkStore();
  const stranger = await fill(emery, { fresh: true });
  assert.deepEqual([stranger.status, (await stranger.json()).reason], [404, "no-access"]);
  for (const areas of [["orders"], ["mac-send"]]) {
    await allow("emery", ["mac-inbox"]);
    await fill(emery, { fresh: true, items: COPY });
    assert.ok(await store.meta(emery));
    await allow("emery", areas);
    assert.equal(await store.meta(emery), null);
    assert.equal((await fill(emery)).status, 404);
    assert.equal((await read(request(worker))).status, 403);
    assert.equal((await send(worker, id(9))).status, 403);
  }
  await allow("emery", ["mac-inbox"]);
  await fill(emery, { fresh: true, items: COPY });
  await allow("emery", ["mac-inbox"], { active: false });
  assert.equal(await store.meta(emery), null);
  assert.deepEqual((await (await staff(request(owner, "/staff"))).json()).people, []);
  // Another admin's copy can't be written or removed this way.
  await sync(other, { fresh: true, items: [{ id: id(8), data: "T1dO" }] });
  assert.equal((await fill(await accountOf("olive"), { fresh: true })).status, 404);
  await disconnect(request(owner, `?for=${await accountOf("olive")}`, "DELETE"));
  assert.equal((await items(other)).length, 1);
});

test("the staff list names employees with a section, and an admin's own changes leave their copy alone", async () => {
  await allow("emery", ["orders", "mac-tasks", "mac-send"]);
  assert.deepEqual((await (await staff(request(owner, "/staff"))).json()).people, [{ id: await accountOf("emery"), name: "emery", areas: ["mac-tasks"] }]);
  assert.ok(!EVERYTHING.includes("mac-send") && EVERYTHING.length === AREAS.length - 1 && !EMPLOYEE_DEFAULT_AREAS.some((area) => area.startsWith("mac-")));
  await sync(owner, { fresh: true, items: [{ id: id(1), data: "QUJD" }] });
  await allow("avery", ["orders"]);
  assert.equal((await items(owner)).length, 1);
});
