import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { memoryPhoneLinkStore, setPhoneLinkStoreForTests } from "../lib/phone-link/store";
import { NextRequest } from "next/server";
import { GET as listAccounts, PATCH as changeSettings, POST as addAccount } from "../app/api/accounts/route";
import { DELETE as removeAccountRoute, PATCH as changeAccount } from "../app/api/accounts/[id]/route";
import { GET as me } from "../app/api/me/route";
import { POST as share } from "../app/api/shared-conversations/route";
import { DELETE as signOut, POST as signIn } from "../app/api/site-access/route";
import { AREAS, canOpen, EMPLOYEE_DEFAULT_AREAS, homePath, type Area, type Viewer } from "../lib/accounts/access-map";
import { createAccount, updateAccount } from "../lib/accounts/admin";
import { ACCOUNT_TIMING, SIGN_IN_LIMITS } from "../lib/accounts/config";
import { hashPassword, verifyPassword } from "../lib/accounts/password";
import { cachedAccountLookup, createAccountToken, renewedSession, resolveViewer } from "../lib/accounts/session";
import { readSharedConversation } from "../lib/accounts/shared-conversations";
import { memoryAccountStore, setAccountStoreForTests, type AccountStore } from "../lib/accounts/store";
import { createSignInLimits } from "../lib/accounts/sign-in-limits";
import { SITE_ACCESS_MAX_FAILURES_TOTAL } from "../lib/site-access-rate-limit";
import { createAccessToken, SITE_ACCESS_COOKIE } from "../lib/site-access";
import { config as middlewareConfig, middleware } from "../middleware";

const ORIGIN = "http://localhost:3000";
const SECRET = "accounts-test-signing-secret";
const SITE_PASSWORD = "made-up-site-password";
const PASSWORD = "made-up-password";
let store: AccountStore;
let client = 0;

beforeEach(() => {
  process.env.SITE_ACCESS_SECRET = SECRET;
  process.env.SITE_ACCESS_PASSWORD = SITE_PASSWORD;
  store = memoryAccountStore();
  setAccountStoreForTests(store);
  setPhoneLinkStoreForTests(memoryPhoneLinkStore());
});

const request = (url: string, { method = "GET", cookie = "", body }: { method?: string; cookie?: string; body?: unknown } = {}) =>
  new NextRequest(`${ORIGIN}${url}`, { method, headers: { cookie, "x-forwarded-for": `192.0.2.${client}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const cookieFor = async (account: { id: string; version: number }) => `${SITE_ACCESS_COOKIE}=${await createAccountToken(account, SECRET)}`;
const sharedCookie = async () => `${SITE_ACCESS_COOKIE}=${await createAccessToken(SECRET)}`;
const makeAdmin = () => createAccount(store, { name: "Avery Admin", username: "avery", password: PASSWORD, role: "admin", areas: [] });
const makeEmployee = (areas?: Area[]) => createAccount(store, { name: "Emery Employee", username: "Emery", password: PASSWORD, ...(areas ? { areas } : {}) });
const employee = (areas: Area[] = EMPLOYEE_DEFAULT_AREAS): Viewer => ({ kind: "account", id: "e", name: "E", username: "e", role: "employee", areas });
const context = (id: string) => ({ params: Promise.resolve({ id }) });

test("passwords are stored as salted hashes", async () => {
  const [first, second] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);
  assert.notEqual(first, second);
  assert.ok(!first.includes(PASSWORD));
  assert.equal(await verifyPassword(PASSWORD, first), true);
  assert.equal(await verifyPassword("something else", first), false);
  for (const stored of [undefined, "", "scrypt$$", "plain$abc$def"]) assert.equal(await verifyPassword("", stored), false);
});

test("employees start with everyday pages and none of the private ones", () => {
  const viewer = employee();
  for (const path of ["/orders", "/api/items", "/api/items/changes", "/production-planning", "/api/weekly-schedules", "/calendar",
    "/print", "/pdf/2-boxes.pdf", "/quick-label", "/shared", "/api/shared-conversations", "/api/me"]) {
    assert.equal(canOpen(viewer, path), true, path);
  }
  for (const path of ["/stats", "/stats/weekly", "/api/reporting/weekly", "/messages", "/api/messages", "/api/ask-tuesday/scan", "/deleted",
    "/api/etsy/connection", "/accounts", "/api/accounts", "/codebase-map", "/api/client-errors", "/something-new", "/api/something-new"]) {
    assert.equal(canOpen(viewer, path), false, path);
  }
  for (const [path, method] of [["/api/shipping/fedex/purchase", "POST"], ["/api/shipping/fedex/purchase/retry", "POST"],
    ["/api/shipping/fedex/cancel", "POST"], ["/api/settings/shipping", "PUT"], ["/api/ask-tuesday", "POST"],
    ["/api/shared-conversations", "POST"], ["/api/shared-conversations/a", "DELETE"], ["/api/accounts", "POST"]] as const) {
    assert.equal(canOpen(viewer, path, method), false, `${method} ${path}`);
  }
});

test("the orders page works with only the orders area", () => {
  const viewer = employee(["orders"]);
  for (const [path, method] of [["/api/debt-snapshots", "POST"], ["/api/backlog-snapshots", "POST"], ["/api/items/reconcile-on-deck", "POST"],
    ["/api/weekly-schedules/reconcile-overdue", "POST"], ["/api/weekly-schedules", "GET"], ["/api/items", "PATCH"], ["/api/order-tracking", "GET"], ["/api/buyer-photos", "GET"],
    ["/api/shipping/labels/summary", "GET"], ["/api/shipping/pdfs", "GET"], ["/api/settings/shipping", "GET"]] as const) {
    assert.equal(canOpen(viewer, path, method), true, `${method} ${path}`);
  }
  assert.equal(canOpen(viewer, "/api/weekly-schedules", "POST"), false);
});

test("disguised paths don't get around the rules", () => {
  const viewer = employee();
  for (const path of ["/api/shipping/fedex/purch%61se", "/api/shipping/labels/../fedex/purchase", "/api/shipping/labels/%2e%2e/fedex/purchase",
    "/api//messages", "/orders/../messages", "/%6dessages", "/api/items%2F..%2Fmessages", "/ordersx", "/%E0%A4%A"]) {
    assert.equal(canOpen(viewer, path, "POST"), false, path);
  }
  for (const path of ["/%61ccounts", "/api/%61ccounts", "/accounts/"]) assert.equal(canOpen({ kind: "shared" }, path), false, path);
});

test("each area opens its own page and removing it closes the page", () => {
  for (const area of AREAS) {
    if (!area.home) continue;
    assert.equal(canOpen(employee([area.id]), area.home), true, area.id);
    assert.equal(canOpen(employee(AREAS.map(({ id }) => id).filter((id) => id !== area.id)), area.home), false, area.id);
    assert.equal(homePath(employee([area.id])), area.home);
  }
  assert.equal(homePath(employee([])), "/no-access");
});

test("every page and API is either in the access list or known to be admin-only", () => {
  // A new route fails here until someone decides who may open it.
  const ADMIN_ONLY = new Set(["/accounts", "/api/accounts", "/api/accounts/x", "/badge-combine-preview", "/codebase-map",
    "/orders-redesign-preview", "/size-color-preview", "/api/phone-link/mac", "/api/phone-link/staff"]);
  const OUTSIDE_ACCOUNTS = new Set(["/", "/access", "/download", "/download/x/x", "/api/site-access", "/api/version", "/api/heartbeat", "/api/webhooks/easypost",
    "/api/backlog-snapshots/cron", "/api/debt-snapshots/cron", "/api/health-snapshots/cron", "/api/stats/delivery-briefing/cron"]);
  const routes = readdirSync("app", { recursive: true, encoding: "utf8" })
    .filter((file) => ["page.tsx", "route.ts"].includes(path.basename(file)))
    .map((file) => `/${path.dirname(file)}`.replace("/.", "/").replace(/\[[^\]]+\]/g, "x"));
  assert.ok(routes.length > 50);
  const everything = employee(AREAS.map(({ id }) => id));
  const undecided = routes.filter((route) => !OUTSIDE_ACCOUNTS.has(route) && !ADMIN_ONLY.has(route)
    && !["GET", "POST"].some((method) => canOpen(everything, route, method)));
  assert.deepEqual(undecided, []);
  for (const route of ADMIN_ONLY) assert.equal(canOpen(everything, route), false, route);
});

test("signing in with a username opens only that account's pages", async () => {
  client = 1;
  await makeAdmin();
  await makeEmployee();
  for (const body of [{ username: "emery", password: "wrong-password" }, { username: "nobody", password: PASSWORD }, { username: "emery", password: SITE_PASSWORD }]) {
    const denied = await signIn(request("/api/site-access", { method: "POST", body }));
    assert.equal(denied.status, 401);
    assert.equal((await denied.json()).error, "Incorrect username or password.");
  }
  const response = await signIn(request("/api/site-access", { method: "POST", body: { username: " EMERY ", password: PASSWORD } }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).home, "/orders");
  const cookie = (response.headers.get("set-cookie") ?? "").split(";")[0]!;
  assert.equal((await middleware(request("/api/items", { cookie }))).status, 200);
  assert.equal((await middleware(request("/api/messages", { cookie }))).status, 403);
  const page = await middleware(request("/messages", { cookie }));
  assert.equal(page.headers.get("location"), `${ORIGIN}/no-access`);
  assert.equal((await middleware(request("/", { cookie }))).headers.get("location"), `${ORIGIN}/orders`);
  const { viewer } = await (await me(request("/api/me", { cookie }))).json();
  assert.deepEqual([viewer.name, viewer.role, viewer.areas], ["Emery Employee", "employee", EMPLOYEE_DEFAULT_AREAS]);
  assert.match((await signOut()).headers.get("set-cookie") ?? "", /Max-Age=0/);
});

test("pausing, removing or changing a password ends older sign-ins", async () => {
  const account = await makeEmployee();
  const token = await createAccountToken(account, SECRET);
  const check = () => resolveViewer(token, SECRET, store);
  assert.ok(await check());
  await store.update(account.id, { active: false }, "later");
  assert.equal(await check(), null);
  await store.update(account.id, { active: true, version: account.version + 1 }, "later");
  assert.equal(await check(), null);
  await store.remove(account.id);
  assert.equal(await check(), null);
});

test("tokens can't be forged, swapped or used after they expire", async () => {
  const [admin, person] = [await makeAdmin(), await makeEmployee()];
  const token = await createAccountToken(person, SECRET);
  assert.equal(await resolveViewer(token.replace(person.id, admin.id), SECRET, store), null);
  assert.equal(await resolveViewer(await createAccountToken(person, "another-secret"), SECRET, store), null);
  assert.equal(await resolveViewer(await createAccountToken(person, SECRET, Date.now(), -1), SECRET, store), null);
  assert.equal(await resolveViewer(token, "", store), null);
});

test("the site password keeps working until an admin turns it off, and never manages people", async () => {
  client = 2;
  const admin = await cookieFor(await makeAdmin());
  const shared = await sharedCookie();
  assert.deepEqual(await resolveViewer(await createAccessToken(SECRET), SECRET, store), { kind: "shared" });
  assert.equal((await addAccount(request("/api/accounts", { method: "POST", cookie: shared, body: { name: "X", username: "xx", password: PASSWORD, role: "admin" } }))).status, 403);
  assert.equal((await middleware(request("/api/accounts", { cookie: shared }))).status, 403);
  assert.equal((await changeSettings(request("/api/accounts", { method: "PATCH", cookie: admin, body: { sharedPassword: false } }))).status, 200);
  assert.equal(await resolveViewer(await createAccessToken(SECRET), SECRET, store), null);
  assert.equal((await signIn(request("/api/site-access", { method: "POST", body: { password: SITE_PASSWORD } }))).status, 403);
  assert.equal((await signIn(request("/api/site-access", { method: "POST", body: { username: "avery", password: PASSWORD } }))).status, 200);
});

test("an admin adds people and changes what they see; employees can't", async () => {
  const admin = await makeAdmin();
  const cookie = await cookieFor(admin);
  const added = await addAccount(request("/api/accounts", { method: "POST", cookie, body: { name: "Emery", username: "emery", password: PASSWORD } }));
  assert.equal(added.status, 201);
  const { account } = await added.json();
  assert.deepEqual([account.role, account.areas], ["employee", EMPLOYEE_DEFAULT_AREAS]);
  assert.ok(!("passwordHash" in account));
  assert.ok(!JSON.stringify(await (await listAccounts(request("/api/accounts", { cookie }))).json()).includes("scrypt"));

  const theirs = await cookieFor((await store.findById(account.id))!);
  for (const body of [{ role: "admin" }, { areas: ["messages"] }]) {
    assert.equal((await changeAccount(request(`/api/accounts/${account.id}`, { method: "PATCH", cookie: theirs, body }), context(account.id))).status, 403);
  }
  const changed = await changeAccount(request(`/api/accounts/${account.id}`, { method: "PATCH", cookie, body: { areas: ["orders", "stats"] } }), context(account.id));
  assert.deepEqual((await changed.json()).account.areas, ["orders", "stats"]);

  for (const body of [{ name: "Other", username: "EMERY", password: PASSWORD }, { name: "", username: "ok", password: PASSWORD },
    { name: "A", username: "has space", password: PASSWORD }, { name: "A", username: "short", password: "abc" },
    { name: "A", username: "area", password: PASSWORD, areas: ["everything"] }, null]) {
    assert.equal((await addAccount(request("/api/accounts", { method: "POST", cookie, body }))).status, 400);
  }
  assert.equal((await removeAccountRoute(request(`/api/accounts/${account.id}`, { method: "DELETE", cookie }), context(account.id))).status, 200);
  assert.equal((await removeAccountRoute(request(`/api/accounts/${account.id}`, { method: "DELETE", cookie }), context(account.id))).status, 404);
});

test("the last admin can't be locked out", async () => {
  const admin = await makeAdmin();
  const cookie = await cookieFor(admin);
  for (const body of [{ role: "employee" }, { active: false }]) {
    assert.equal((await changeAccount(request(`/api/accounts/${admin.id}`, { method: "PATCH", cookie, body }), context(admin.id))).status, 400);
  }
  assert.equal((await removeAccountRoute(request(`/api/accounts/${admin.id}`, { method: "DELETE", cookie }), context(admin.id))).status, 400);
});

test("access lookups are cached briefly and a failed lookup never lets anyone in", async () => {
  const account = await makeEmployee();
  let now = 0;
  let lookups = 0;
  let broken = false;
  const lookup = cachedAccountLookup(() => ({ ...store, findById: async (id) => {
    lookups++;
    if (broken) throw new Error("offline");
    return store.findById(id);
  } }), () => now);
  await lookup.findById(account.id);
  await lookup.findById(account.id);
  assert.equal(lookups, 1);
  now += ACCOUNT_TIMING.lookupCacheMs;
  broken = true;
  await assert.rejects(lookup.findById(account.id));
  broken = false;
  assert.ok(await lookup.findById(account.id));

  setAccountStoreForTests({ ...store, findById: async () => { throw new Error("offline"); } });
  assert.equal((await middleware(request("/api/items", { cookie: await cookieFor({ id: "offline-account", version: 1 }) }))).status, 503);
});

test("only an admin shares conversations, and only known fields are kept", async () => {
  const cookie = await cookieFor(await makeEmployee());
  assert.equal((await share(request("/api/shared-conversations", { method: "POST", cookie, body: {} }))).status, 403);
  assert.equal((await share(request("/api/shared-conversations", { method: "POST", cookie: await sharedCookie(), body: {} }))).status, 403);
  const input = { id: "etsy-1", customer: "Casey Customer", source: "etsy", privateNote: "keep private",
    messages: [{ from: "customer", at: "2026-12-01T10:00:00Z", text: "Hello", internal: "private" }] };
  const saved = readSharedConversation(input, "Avery");
  assert.ok(!JSON.stringify(saved).includes("private"));
  assert.equal(saved.title, "Casey Customer");
  for (const bad of [{ ...input, id: "../x" }, { ...input, messages: [] }, { ...input, messages: [{ from: "someone", text: "x" }] }, { ...input, customer: "" }]) {
    assert.throws(() => readSharedConversation(bad, "Avery"));
  }
});

test("only the app manifest, icons and uploads that check for themselves skip the sign-in check", () => {
  const checked = (path: string) => new RegExp(`^${middlewareConfig.matcher[0]}$`).test(path);
  for (const path of ["/manifest.webmanifest", "/app-icon/192.png", "/app-icon/512.png", "/api/box-requests/abc/picture"]) assert.equal(checked(path), false, path);
  for (const path of ["/", "/orders", "/api/items", "/api/accounts", "/api/box-requests", "/api/box-requests/abc", "/api/box-requests/abc/picture/x", "/manifest", "/app-iconx", "/images/hanging-examples.png"]) assert.equal(checked(path), true, path);
});

test("a sign-in in use never runs out, and an unused one eventually does", async () => {
  const person = { id: "abc", version: 3 };
  const start = Date.now();
  const token = await createAccountToken(person, SECRET, start);
  assert.equal(await renewedSession(token, SECRET, start + ACCOUNT_TIMING.sessionRenewMs / 2), null);
  const later = start + ACCOUNT_TIMING.sessionMs - 1000;
  const renewed = await renewedSession(token, SECRET, later);
  assert.ok(renewed?.token.startsWith(`account.abc.3.${later + ACCOUNT_TIMING.sessionMs}.`));
  assert.equal(await renewedSession(token, SECRET, start + ACCOUNT_TIMING.sessionMs + 1), null);
  assert.equal(await renewedSession(token, "another-secret", later), null);
  assert.equal(await renewedSession(await createAccessToken(SECRET, start), SECRET, later), null);
});

test("checking who is signed in extends the sign-in, but not for someone turned off", async () => {
  const person = await createAccount(store, { name: "Rowan", username: "rowan", password: "made-up-password", role: "employee" });
  const old = await createAccountToken(person, SECRET, Date.now() - 2 * ACCOUNT_TIMING.sessionRenewMs);
  const ask = () => me(new Request("http://localhost/api/me", { headers: { cookie: `${SITE_ACCESS_COOKIE}=${old}` } }));
  assert.match((await ask()).headers.get("set-cookie") ?? "", /account\..*Max-Age=34560000/);
  await updateAccount(store, person.id, { active: false });
  const refused = await ask();
  assert.equal(refused.status, 401);
  assert.equal(refused.headers.get("set-cookie"), null);
});

test("the people list names every access choice for the Mac app", async () => {
  const cookie = await cookieFor(await makeAdmin());
  const { areas } = await (await listAccounts(request("/api/accounts", { cookie }))).json();
  assert.deepEqual(areas.map((area: { id: string }) => area.id), AREAS.map((area) => area.id));
  assert.ok(areas.every((area: { label: string; detail: string }) => area.label && area.detail));
});

const SHORT = "ab1c";
const makeStaff = () => createAccount(store, { name: "Shop Staff", username: "staff", password: SHORT });

test("employees may use four characters; admins and new admins may not", async () => {
  const cookie = await cookieFor(await makeAdmin());
  const add = (body: object) => addAccount(request("/api/accounts", { method: "POST", cookie, body }));
  assert.equal((await add({ name: "A", username: "three", password: "abc" })).status, 400);
  assert.equal((await add({ name: "A", username: "boss", password: SHORT, role: "admin" })).status, 400);
  const added = await add({ name: "Shop Staff", username: "staff", password: SHORT });
  assert.equal(added.status, 201);
  const { account } = await added.json();
  assert.ok(!("shortPassword" in account));

  const change = (body: object) => changeAccount(request(`/api/accounts/${account.id}`, { method: "PATCH", cookie, body }), context(account.id));
  const refused = await change({ role: "admin" });
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).error, /at least 8 characters.*Shop Staff/);
  assert.equal((await change({ role: "admin", password: SHORT })).status, 400);
  assert.equal((await change({ password: "zz9z" })).status, 200);
  assert.equal((await change({ role: "admin" })).status, 400);
  assert.equal((await change({ password: PASSWORD })).status, 200);
  assert.equal((await change({ role: "admin" })).status, 200);
  assert.equal((await change({ password: SHORT })).status, 400);
  assert.equal((await change({ role: "employee", password: SHORT })).status, 200);
  // The Mac app promotes with the role and a new password in one request.
  assert.equal((await change({ role: "admin", password: PASSWORD })).status, 200);
  const promoted = (await store.findById(account.id))!;
  assert.deepEqual([promoted.role, promoted.shortPassword, await verifyPassword(PASSWORD, promoted.passwordHash)], ["admin", false, true]);
});

test("an account saved before short passwords still signs in and can become an admin", async () => {
  client = 10;
  const { shortPassword: _short, ...older } = await makeEmployee();
  store = memoryAccountStore([older]);
  setAccountStoreForTests(store);
  assert.equal((await signIn(request("/api/site-access", { method: "POST", body: { username: "emery", password: PASSWORD } }))).status, 200);
  assert.equal((await updateAccount(store, older.id, { role: "admin" }))?.role, "admin");
});

test("guessing one account from many addresses is stopped, but its own devices and other people still get in", async () => {
  const staff = await makeStaff();
  await makeEmployee();
  const attempt = (address: number, username: string, password: string, cookie = "") => {
    client = address;
    return signIn(request("/api/site-access", { method: "POST", cookie, body: { username, password } }));
  };
  const first = await attempt(100, "staff", SHORT);
  const device = first.headers.getSetCookie().find((value) => value.startsWith("tuesday_known_device_"))!.split(";")[0]!;
  // Sent all at once, so none has finished when the next is checked.
  const guesses = await Promise.all(Array.from({ length: 3 * SIGN_IN_LIMITS.maxFailuresPerAccount }, (_, index) => attempt(101 + index, "staff", "nope")));
  assert.equal(guesses.filter(({ status }) => status === 401).length, SIGN_IN_LIMITS.maxFailuresPerAccount);
  assert.equal((await attempt(140, "staff", SHORT)).status, 429);
  assert.equal((await attempt(141, "emery", PASSWORD)).status, 200);
  assert.equal((await attempt(142, "staff", SHORT, device)).status, 200);
  assert.equal((await attempt(143, "staff", SHORT, `${device}0`)).status, 429);
  // The mark opens nothing by itself, and a new password ends it and clears the count.
  assert.equal(await resolveViewer(device.split("=")[1], SECRET, store), null);
  await updateAccount(store, staff.id, { password: "zz9z" });
  assert.equal((await attempt(144, "staff", "zz9z")).status, 200);
});

test("wrong tries on one account are capped for the day, known or not", () => {
  for (const knownDevice of [false, true]) {
    const limits = createSignInLimits();
    const account = { id: "a", version: 1 };
    let now = Date.now();
    let counted = 0;
    for (let window = 0; window < 10; window++) {
      for (let index = 0; index < 20; index++) {
        if (limits.begin({ client: `${window}-${index}`, username: "staff", account, knownDevice }, now).retryAfterMs === 0) counted++;
      }
      now += SIGN_IN_LIMITS.accountWindowMs;
    }
    assert.equal(counted, SIGN_IN_LIMITS.maxFailuresPerAccountPerDay);
    assert.equal(limits.begin({ client: "later", username: "staff", account, knownDevice }, now + SIGN_IN_LIMITS.accountDayMs).retryAfterMs, 0);
  }
});

test("right passwords use up no tries, and a flood elsewhere doesn't stop a known device", () => {
  const limits = createSignInLimits();
  const account = { id: "a", version: 1 };
  for (let index = 0; index < 2 * SITE_ACCESS_MAX_FAILURES_TOTAL; index++) {
    const attempt = limits.begin({ client: "shop", username: "staff", account });
    assert.equal(attempt.retryAfterMs, 0);
    attempt.succeed();
  }
  for (let index = 0; index < SITE_ACCESS_MAX_FAILURES_TOTAL; index++) limits.begin({ client: `c${index}`, username: `n${index}` });
  assert.ok(limits.begin({ client: "shop", username: "staff", account }).retryAfterMs > 0);
  assert.equal(limits.begin({ client: "shop", username: "staff", account, knownDevice: true }).retryAfterMs, 0);
});
