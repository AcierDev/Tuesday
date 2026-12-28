// "I bought this label": what the Shipping chat (or anyone) tells the dashboard
// after a purchase. Nothing here buys, voids or schedules anything with a carrier.
import { LABEL_REPORT_LIMITS, LABEL_SOURCES } from "@/config/fedex-pickup";
import { AccountInputError } from "@/lib/accounts/admin";
import { pacificTime } from "@/lib/fedex-pickup";
import { normalizeTrackingInfo } from "@/lib/shipping-label-extraction";
import type { ShippingLabelCarrier } from "@/types/shipping-labels";
import type { LabelPurchase } from "./store";

const MS_PER_DAY = 24 * 60 * 60_000;
const CARRIERS: readonly ShippingLabelCarrier[] = ["UPS", "FedEx", "USPS"];
const PACIFIC_CLOCK = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;
const ORDER_ID = /^[\w.-]{1,100}$/;

export function carrierOf(trackingNumber: string): ShippingLabelCarrier | null {
  return CARRIERS.find((carrier) => normalizeTrackingInfo({ trackingNumber, carrier })) ?? null;
}

function readTracking(value: unknown): string[] {
  const text = Array.isArray(value) ? value.join(" ") : value;
  if (typeof text !== "string") throw new AccountInputError("Enter the tracking number.");
  // Numbers are often copied in groups of four, so a single one may hold spaces.
  const whole = text.replace(/\s+/g, "").toUpperCase();
  const numbers = !Array.isArray(value) && carrierOf(whole) ? [whole]
    : [...new Set(text.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
  if (!numbers.length) throw new AccountInputError("Enter the tracking number.");
  if (numbers.length > LABEL_REPORT_LIMITS.maxTracking) throw new AccountInputError("Too many tracking numbers at once.");
  const wrong = numbers.find((number) => !carrierOf(number));
  if (wrong) throw new AccountInputError(`“${wrong.slice(0, 40)}” isn’t a UPS, FedEx or USPS tracking number.`);
  return numbers;
}

function readBoughtAt(value: unknown, now: number): number {
  const clock = typeof value === "string" ? PACIFIC_CLOCK.exec(value) : null;
  const at = clock ? pacificTime(clock[1]!, Number(clock[2]) * 60 + Number(clock[3])) : Number.NaN;
  if (Number.isNaN(at)) throw new AccountInputError("Enter when the label was bought, in Pacific time.");
  if (at > now + LABEL_REPORT_LIMITS.clockSkewMs) throw new AccountInputError("That time hasn’t happened yet.");
  if (at < now - LABEL_REPORT_LIMITS.maxAgeDays * MS_PER_DAY) throw new AccountInputError("That is too long ago to report.");
  return at;
}

export function readLabelReport(body: unknown, now = Date.now()): LabelPurchase[] {
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const source = LABEL_SOURCES.find((entry) => entry.id === input.boughtFrom);
  if (!source) throw new AccountInputError("Choose where the label was bought.");
  if (input.voided !== undefined && typeof input.voided !== "boolean") throw new AccountInputError("Invalid request.");
  const orderId = typeof input.orderId === "string" ? input.orderId.trim() : "";
  if (orderId && !ORDER_ID.test(orderId)) throw new AccountInputError("That order id isn’t valid.");
  const boughtAt = readBoughtAt(input.boughtAt, now);
  return readTracking(input.trackingNumbers).map((trackingNumber) => ({
    trackingNumber, carrier: carrierOf(trackingNumber), account: source.account, boughtAt, exact: true,
    orderId: orderId || null, voided: input.voided === true, source: "report", savedAt: now,
  }));
}
