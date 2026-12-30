import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";

import { GET as statusRoute } from "../app/api/shipping/fedex-pickup-status/route";
import { GET, POST } from "../app/api/shipping/label-purchases/route";
import { canOpen, EMPLOYEE_DEFAULT_AREAS, type Viewer } from "../lib/accounts/access-map";
import { pacificTime, pickupStatus, type PickupLabel } from "../lib/fedex-pickup";
import { recordUploadedLabel } from "../lib/label-purchases/from-label";
import { carrierOf, readLabelReport } from "../lib/label-purchases/report";
import { currentPickupStatus, setUploadedFedExForTests } from "../lib/label-purchases/status";
import { memoryLabelPurchaseStore, setLabelPurchaseStoreForTests, type LabelPurchaseStore } from "../lib/label-purchases/store";

// Monday, December 28, 2026.
const MONDAY = "2026-12-28", TUESDAY = "2026-12-29", SATURDAY = "2027-01-02";
const at = (day: string, hour: number, minute = 0) => pacificTime(day, hour * 60 + minute);
const label = (boughtAt: number, more: Partial<PickupLabel> = {}): PickupLabel => ({ account: "583", boughtAt, exact: true, ...more });
const state = (labels: PickupLabel[], now: number) => pickupStatus(labels, now).state;
const FEDEX = "873638168463", FEDEX_2 = "873638168474", UPS = "1ZKC90500308571540";
let store: LabelPurchaseStore;

beforeEach(() => {
  store = memoryLabelPurchaseStore();
  setLabelPurchaseStoreForTests(store);
  setUploadedFedExForTests(async () => []);
});

test("Pacific clock times convert in winter, summer and on a clock change", () => {
  assert.equal(new Date(at(MONDAY, 13)).toISOString(), "2026-12-28T21:00:00.000Z");
  assert.equal(new Date(at("2026-07-01", 13)).toISOString(), "2026-07-01T20:00:00.000Z");
  assert.equal(new Date(at("2026-11-01", 13)).toISOString(), "2026-11-01T21:00:00.000Z");
});

test("a 583 label from after 1 PM yesterday through 1 PM today means a 2:45 pickup", () => {
  const now = at(TUESDAY, 14);
  assert.equal(pickupStatus([label(at(TUESDAY, 10))], now).label, "FedEx pickup 2:45 PM");
  assert.equal(state([label(at(TUESDAY, 13))], now), "scheduled");
  assert.equal(state([label(at(MONDAY, 13, 1))], now), "scheduled");
  assert.equal(state([label(at(MONDAY, 13))], now), "none");
  assert.equal(state([label(at(TUESDAY, 13, 1))], now), "none");
});

test("from 3:30 PM the day's pickup stops showing, and the next day starts from its own labels", () => {
  const today = [label(at(MONDAY, 10))];
  assert.equal(state(today, at(MONDAY, 15, 29)), "scheduled");
  for (const now of [at(MONDAY, 15, 30), at(MONDAY, 23, 59)]) {
    assert.equal(pickupStatus(today, now).label, "No more FedEx pickup today");
    assert.equal(state([label(at(MONDAY, 10), { account: null })], now), "none");
  }
  assert.equal(pickupStatus(today, at(TUESDAY, 0)).label, "No FedEx pickup yet");
  // Bought after yesterday's cutoff: it brings today's truck, not yesterday's.
  const late = [label(at(MONDAY, 16))];
  assert.equal(state(late, at(MONDAY, 17)), "none");
  assert.equal(state(late, at(TUESDAY, 0)), "scheduled");
});

test("other accounts don't count, and the words change after the cutoff", () => {
  const others = [label(at(TUESDAY, 10), { account: "125" }), label(at(TUESDAY, 10), { account: "etsy" })];
  assert.equal(pickupStatus(others, at(TUESDAY, 11)).label, "No FedEx pickup yet");
  assert.equal(pickupStatus(others, at(TUESDAY, 14)).label, "No FedEx pickup today");
});

test("anything the records can't settle is not confirmed", () => {
  const now = at(TUESDAY, 15);
  assert.equal(state([label(at(TUESDAY, 10), { account: null })], now), "unconfirmed");
  assert.equal(state([label(at(TUESDAY, 10), { voided: true })], now), "unconfirmed");
  // Uploaded just after a cutoff: it may have been bought just before.
  assert.equal(state([label(at(TUESDAY, 13, 10), { exact: false })], now), "unconfirmed");
  assert.equal(state([label(at(MONDAY, 13, 10), { exact: false })], now), "unconfirmed");
  assert.equal(state([label(at(TUESDAY, 12, 50), { exact: false })], now), "scheduled");
  assert.equal(state([label(at(SATURDAY, 10))], at(SATURDAY, 11)), "unconfirmed");
  // One good label settles it whatever else is there.
  assert.equal(state([label(at(TUESDAY, 9), { voided: true }), label(at(TUESDAY, 10))], now), "scheduled");
});

test("after a weekend or holiday only the same day's labels are sure", () => {
  const now = at(MONDAY, 14), friday = "2026-12-25", thursday = "2026-12-24";
  assert.equal(state([label(at(MONDAY, 10))], now), "scheduled");
  assert.equal(state([label(at("2026-12-27", 18))], now), "unconfirmed");
  // Friday was Christmas, so the last regular day was Thursday.
  assert.equal(state([label(at(thursday, 15))], now), "unconfirmed");
  assert.equal(state([label(at(thursday, 12))], now), "none");
  assert.equal(state([label(at(friday, 9))], at(friday, 11)), "unconfirmed");
});

async function pdf(...pages: string[]): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const text of pages) document.addPage([800, 200]).drawText(text, { x: 5, y: 100, size: 8, font });
  return Buffer.from(await document.save());
}
const fedex = (tracking: string, system: string) =>
  `SHIP DATE: 28DEC26 CAD: ${system}/INET4535 BILL SENDER 9632 0019 6 (000 000 0000) 0 00 ${tracking.replace(/(\d{4})(?=\d)/g, "$1 ")}`;

test("an uploaded label records its own account, once, and never overwrites a report", async () => {
  await recordUploadedLabel(await pdf(fedex(FEDEX, "261555749"), fedex(FEDEX_2, "261635767")), "order-1", () => store, at(TUESDAY, 10));
  const rows = Object.fromEntries((await store.since(0)).map((row) => [row.trackingNumber, row]));
  assert.equal(rows[FEDEX]?.account, "583");
  assert.equal(rows[FEDEX_2]?.account, "125");

  await store.report(readLabelReport({ trackingNumbers: FEDEX, boughtFrom: "fedex-583", boughtAt: `${MONDAY}T12:30` }, at(TUESDAY, 11))[0]!);
  await recordUploadedLabel(await pdf(fedex(FEDEX, "261555749")), null, () => store, at(TUESDAY, 12));
  const [kept] = (await store.since(0)).filter((row) => row.trackingNumber === FEDEX);
  assert.equal(kept?.boughtAt, at(MONDAY, 12, 30));
  assert.equal(kept?.orderId, "order-1");
  assert.equal((await store.since(0)).length, 2);
});

test("a file that can't be read never breaks the upload", async () => {
  await recordUploadedLabel(Buffer.from("not a pdf"), null, () => store);
  await recordUploadedLabel(await pdf(fedex(FEDEX, "261555749")), null, () => { throw new Error("database down"); });
  assert.equal((await store.since(0)).length, 0);
});

test("a FedEx picture label nobody reported makes it not confirmed until it is", async () => {
  const now = at(TUESDAY, 14);
  setUploadedFedExForTests(async () => [{ trackingNumber: FEDEX, createdAt: at(TUESDAY, 11) }]);
  assert.equal((await currentPickupStatus(now)).state, "unconfirmed");
  await store.report(readLabelReport({ trackingNumbers: FEDEX, boughtFrom: "etsy", boughtAt: `${TUESDAY}T11:00` }, now)[0]!);
  assert.equal((await currentPickupStatus(now)).state, "none");
});

test("when the records can't be read it says so instead of guessing", async () => {
  setUploadedFedExForTests(async () => { throw new Error("database down"); });
  assert.equal((await currentPickupStatus()).state, "unconfirmed");
});

test("reports are checked before anything is saved", () => {
  const now = at(TUESDAY, 11);
  const good = { trackingNumbers: `${FEDEX}, ${UPS}`, boughtFrom: "fedex-583", boughtAt: `${TUESDAY}T10:45` };
  assert.deepEqual(readLabelReport(good, now).map((row) => [row.carrier, row.boughtAt]), [["FedEx", at(TUESDAY, 10, 45)], ["UPS", at(TUESDAY, 10, 45)]]);
  assert.equal(readLabelReport({ ...good, trackingNumbers: "8736 3816 8463" }, now)[0]?.trackingNumber, FEDEX);
  for (const bad of [{ trackingNumbers: "" }, { trackingNumbers: "12345" }, { boughtFrom: "583" }, { boughtAt: "yesterday" },
    { boughtAt: `${TUESDAY}T12:00` }, { boughtAt: "2026-11-01T10:00" }, { orderId: "../x" }, { voided: "yes" }]) {
    assert.throws(() => readLabelReport({ ...good, ...bad }, now), Error, JSON.stringify(bad));
  }
  assert.equal(carrierOf(UPS), "UPS");
});

test("the report route saves once however often it is sent, and holds no account number", async () => {
  const now = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Los_Angeles", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
  const send = (body: unknown) => POST(new Request("http://localhost/api/shipping/label-purchases", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  const report = { trackingNumbers: FEDEX, boughtFrom: "fedex-583", boughtAt: now, orderId: "order-1" };
  assert.equal((await send(report)).status, 200);
  assert.equal((await send(report)).status, 200);
  assert.equal((await (await GET()).json()).labels.length, 1);
  assert.equal(await store.hasLive("order-1"), true);
  await send({ ...report, voided: true });
  assert.equal(await store.hasLive("order-1"), false);
  assert.equal((await send({ ...report, boughtFrom: "" })).status, 400);
  assert.equal((await send("{")).status, 400);
  const status = await (await statusRoute()).json();
  assert.deepEqual(Object.keys(status).sort(), ["date", "detail", "label", "state", "time"]);
});

test("every signed-in person sees the tag, but only shipping can report", () => {
  const person = (areas: typeof EMPLOYEE_DEFAULT_AREAS): Viewer => ({ kind: "account", id: "1", name: "E", username: "e", role: "employee", areas });
  assert.equal(canOpen(person([]), "/api/shipping/fedex-pickup-status"), true);
  assert.equal(canOpen(person([]), "/api/shipping/label-purchases", "POST"), false);
  assert.equal(canOpen(person(["shipping"]), "/api/shipping/label-purchases", "POST"), true);
  assert.equal(canOpen(person(["shipping"]), "/label-report"), true);
});
