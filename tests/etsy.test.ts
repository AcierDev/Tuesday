import assert from "node:assert/strict";
import { test } from "node:test";

import { buildAuthorizeUrl, parseTokenResponse, pkceChallenge, userIdFromAccessToken } from "../lib/etsy/oauth";
import {
  capitalizeCustomerName,
  etsyTrackingBody,
  isImportableReceipt,
  parseEtsyDesign,
  parseEtsySize,
  manualIntakeReason,
  planReceiptImport,
  baseCustomerName,
  shipByDate,
  type EtsyReceipt,
} from "../lib/etsy/receipt-mapping";
import { hasPendingFollowUps } from "../lib/shipping-labels/purchase-records";
import { needsEtsyImportReview } from "../lib/etsy/import-review";

test("PKCE challenge matches the RFC 7636 example", () => {
  assert.equal(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("authorize URL carries the PKCE challenge, state and scopes", () => {
  const url = new URL(buildAuthorizeUrl({ keystring: "key123", redirectUri: "https://x.test/cb", state: "s1", codeChallenge: "c1" }));
  assert.equal(url.origin + url.pathname, "https://www.etsy.com/oauth/connect");
  assert.equal(url.searchParams.get("client_id"), "key123");
  assert.equal(url.searchParams.get("redirect_uri"), "https://x.test/cb");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("scope"), "shops_r transactions_r transactions_w email_r");
});

test("token responses become absolute expiry times", () => {
  const tokens = parseTokenResponse({ access_token: "123.abc", refresh_token: "123.def", expires_in: 3600 }, 1000);
  assert.equal(tokens.accessTokenExpiresAt, 1000 + 3_600_000);
  assert.equal(userIdFromAccessToken(tokens.accessToken), "123");
  assert.throws(() => parseTokenResponse({ access_token: "x" }, 0));
});

test("designs parse from both Etsy title styles", () => {
  assert.equal(parseEtsyDesign("Carbon | Geometric Striped Wood Wall Art | 3D Modern Decor"), "Striped Carbon");
  assert.equal(parseEtsyDesign("Geometric Wood Wall Art - Sapphire Horizon"), "Sapphire");
  assert.equal(parseEtsyDesign("Coastal Gradient | Geometric Wood Art"), "Coastal Gradient");
  assert.equal(parseEtsyDesign("Gift card"), "");
});

test("sizes map Etsy options to board sizes", () => {
  assert.equal(parseEtsySize('30" x 6 feet'), "24 x 10");
  assert.equal(parseEtsySize("36&quot; x 5 feet"), "20 x 12");
  assert.equal(parseEtsySize('18" x 3 feet'), "14 x 7");
  assert.equal(parseEtsySize('24" x 36"'), '24" x 36"');
  assert.equal(parseEtsySize("Large"), "Contact Akiva");
});

test("names, ship-by dates and tracking payloads", () => {
  assert.equal(capitalizeCustomerName("jane doe (gift)"), "Jane Doe (gift)");
  // 2026-10-30 06:00 UTC is still Oct 29 in Los Angeles.
  assert.equal(shipByDate(Date.UTC(2026, 9, 30, 6) / 1000), "2026-10-29");
  assert.equal(shipByDate(null), "");
  assert.deepEqual(etsyTrackingBody("7946"), { tracking_code: "7946", carrier_name: "fedex", send_bcc: false });
});

const receipt: EtsyReceipt = {
  receipt_id: 3001,
  status: "paid",
  is_paid: true,
  is_shipped: false,
  name: "jane doe",
  first_line: "10 Main St",
  second_line: "",
  city: "Austin",
  state: "TX",
  zip: "78701",
  country_iso: "us",
  message_from_buyer: "Please hang &amp; love",
  transactions: [
    {
      transaction_id: 501, quantity: 2, title: "Coastal Gradient | Geometric Wood Wall Art",
      expected_ship_date: Date.UTC(2026, 10, 5, 12) / 1000,
      variations: [
        { formatted_name: "Size", formatted_value: '30" x 4 feet' },
        { formatted_name: "Orientation", formatted_value: "Vertical" },
        { formatted_name: "Personalization", formatted_value: "Kai &amp; Mo" },
      ],
    },
    {
      transaction_id: 502, quantity: 1, title: "Carbon | Geometric Wood Wall Art",
      variations: [{ formatted_name: "Size", formatted_value: '36" x 5 feet' }, { formatted_name: "Style", formatted_value: "Center Fade" }],
    },
    { transaction_id: 503, quantity: 1, title: "Digital guide", is_digital: true },
  ],
};

test("a receipt becomes one linked, flagged order per physical unit (SOP name tokens)", () => {
  let next = 0;
  const { orders, manualReason } = planReceiptImport(receipt, 42, () => `id-${++next}`);
  assert.equal(manualReason, null);
  assert.deepEqual(orders.map((order) => order.customerName), [
    "[SH] Jane Doe (1/3) (vertical)", "[SH] Jane Doe (2/3) (vertical)", "Jane Doe (3/3) (center fade)",
  ]);
  assert.deepEqual(orders.map((order) => order.etsyOrder), [
    { receiptId: "3001", transactionId: "501", quantityIndex: 1 },
    { receiptId: "3001", transactionId: "501", quantityIndex: 2 },
    { receiptId: "3001", transactionId: "502", quantityIndex: 1 },
  ]);
  assert.ok(orders.every((order) => order.etsyImportReview === true));
  const [first, , last] = orders;
  assert.equal(first?.size, "16 x 10");
  assert.equal(first?.design, "Coastal Gradient");
  assert.equal(first?.dueDate, "2026-11-05");
  assert.equal(first?.tags?.isVertical, true);
  assert.equal(first?.tags?.hasCustomerMessage, true);
  assert.equal(first?.notes, "Etsy options: Personalization: Kai & Mo\nEtsy note: Please hang & love");
  assert.deepEqual(first?.shippingDetails, {
    name: "jane doe", street1: "10 Main St", city: "Austin", state: "TX", postalCode: "78701", country: "US",
  });
  assert.equal(last?.size, "20 x 12");
  assert.equal(last?.notes, "Etsy options: Style: Center Fade\nEtsy note: Please hang & love");
  assert.equal(last?.tags?.isVertical, false);
  assert.equal(first?.createdAt, 42);
});

function artworkWithOrientation(...values: string[]) {
  return {
    transaction_id: 504, title: "Coastal Dream | Geometric Wood Wall Art",
    variations: [
      { formatted_name: "Size", formatted_value: "18&quot; x 3 feet" },
      ...values.map(formatted_value => ({ formatted_name: "Orientation", formatted_value })),
      { formatted_name: "Personalization", formatted_value: "Portrait of the family" },
    ],
  };
}

test("Etsy Portrait sets both Vertical and the customer tag, preserving the base size and unit links", () => {
  const { orders, manualReason } = planReceiptImport({
    ...receipt,
    transactions: [
      { ...artworkWithOrientation("Portrait"), quantity: 2 },
      { ...artworkWithOrientation("Landscape"), transaction_id: 505 },
    ],
  }, 42, () => "test");
  assert.equal(manualReason, null);
  assert.deepEqual(orders.map(order => order.customerName), [
    "Jane Doe (1/3) (vertical)", "Jane Doe (2/3) (vertical)", "Jane Doe (3/3)",
  ]);
  assert.deepEqual(orders.map(order => order.tags?.isVertical), [true, true, false]);
  assert.deepEqual(orders.map(order => order.etsyOrder), [
    { receiptId: "3001", transactionId: "504", quantityIndex: 1 },
    { receiptId: "3001", transactionId: "504", quantityIndex: 2 },
    { receiptId: "3001", transactionId: "505", quantityIndex: 1 },
  ]);
  for (const order of orders) {
    assert.equal(order.size, "14 x 7");
    assert.equal(order.design, "Coastal Dream");
    assert.equal(order.etsyImportReview, true);
    assert.equal(order.notes, "Etsy options: Personalization: Portrait of the family\nEtsy note: Please hang & love");
  }
});

test("only an exact Orientation choice sets vertical, ignoring personalization and buyer notes", () => {
  for (const [options, vertical] of [
    [["  pOrTrAiT  "], true], [["Vertical"], true], [["Portrait", "Vertical"], true],
    [["Landscape"], false], [["Horizontal"], false], [[], false],
  ] as const) {
    const { orders, manualReason } = planReceiptImport({
      ...receipt, message_from_buyer: "Vertical portrait", transactions: [artworkWithOrientation(...options)],
    }, 0, () => "test");
    assert.equal(manualReason, null);
    assert.equal(orders[0]?.tags?.isVertical, vertical);
    assert.equal(orders[0]?.customerName, vertical ? "Jane Doe (vertical)" : "Jane Doe");
  }
});

test("contradictory or unknown Orientation choices leave the receipt intact for manual intake", () => {
  for (const options of [["Portrait", "Landscape"], ["Horizontal", "Vertical"], ["Not Portrait"], [""]]) {
    const plan = planReceiptImport({
      ...receipt, transactions: [...receipt.transactions!, artworkWithOrientation(...options)],
    }, 0, () => "test");
    assert.deepEqual(plan.orders, []);
    assert.match(plan.manualReason ?? "", /orientation/i);
  }
});

test("fees, samples, framed pieces, rush and unknown sizes are left for manual intake", () => {
  const artwork = receipt.transactions![1]!;
  const withOption = (formatted_name: string, formatted_value: string) =>
    ({ ...artwork, variations: [...artwork.variations!, { formatted_name, formatted_value }] });
  assert.equal(manualIntakeReason(artwork), null);
  assert.match(manualIntakeReason({ ...artwork, title: "Custom color fee" }) ?? "", /Not standard artwork/);
  assert.match(manualIntakeReason({ ...artwork, title: "Samples for Carey" }) ?? "", /Not standard artwork/);
  assert.match(manualIntakeReason(withOption("Frame", "Framed")) ?? "", /Not standard artwork/);
  assert.match(manualIntakeReason(withOption("Production time", "Rush 1-3 days")) ?? "", /Rush/);
  assert.match(manualIntakeReason({ ...artwork, variations: [{ formatted_name: "Size", formatted_value: "Huge" }] }) ?? "", /Unknown size "Huge"/);
  assert.match(manualIntakeReason({ ...artwork, variations: [] }) ?? "", /Unknown size/);

  const mixed = { ...receipt, transactions: [...receipt.transactions!, { transaction_id: 504, title: "Custom color fee" }] };
  const plan = planReceiptImport(mixed, 0, () => "x");
  assert.deepEqual(plan.orders, []);
  assert.match(plan.manualReason ?? "", /Custom color fee/);
});

test("base names ignore brand, unit and option tokens", () => {
  assert.equal(baseCustomerName("[SH] Jane Doe (2/3) (vertical)"), "jane doe");
  assert.equal(baseCustomerName("Lee Madden (6 unframed panels requested)"), "lee madden");
});

test("only paid, unshipped, live receipts import", () => {
  assert.equal(isImportableReceipt(receipt), true);
  assert.equal(isImportableReceipt({ ...receipt, is_shipped: true }), false);
  assert.equal(isImportableReceipt({ ...receipt, status: "canceled" }), false);
  assert.equal(isImportableReceipt({ ...receipt, status: "fully refunded" }), false);
});

test("a failed Etsy tracking upload offers Retry", () => {
  assert.equal(hasPendingFollowUps({ labelStatus: "done", trackerStatus: "done", etsyStatus: "failed" }), true);
  assert.equal(hasPendingFollowUps({ labelStatus: "done", trackerStatus: "done", etsyStatus: "skipped" }), false);
});

test("the Etsy import loop follows the production gating and its own opt-out", async () => {
  const { shouldStartEtsySync } = await import("../lib/etsy/sync-gate");
  const production = { NODE_ENV: "production", NEXT_RUNTIME: "nodejs" };
  assert.equal(shouldStartEtsySync(production), true);
  assert.equal(shouldStartEtsySync({ ...production, ETSY_SYNC_ENABLED: "false" }), false);
  assert.equal(shouldStartEtsySync({ ...production, NODE_ENV: "development" }), false);
});

test("only an explicit pending import flag requires an Etsy review", () => {
  assert.equal(needsEtsyImportReview({ etsyImportReview: true }), true);
  assert.equal(needsEtsyImportReview({ etsyImportReview: false }), false);
  assert.equal(needsEtsyImportReview({}), false);
});
