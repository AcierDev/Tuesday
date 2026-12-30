// Whether FedEx is expected today, worked out from label records. FedEx never
// confirms an automatic pickup, so "scheduled" means "the rule says so".
import { FEDEX_HOLIDAYS, FEDEX_PICKUP } from "@/config/fedex-pickup";

export type PickupLabel = {
  /** "583", "125", "etsy"…; null when the label doesn't show it. */
  account: string | null;
  boughtAt: number;
  /** False when boughtAt is really the upload time. */
  exact: boolean;
  voided?: boolean;
};

export type PickupState = "scheduled" | "none" | "unconfirmed";
export type PickupStatus = {
  state: PickupState;
  /** Short text for the corner tag. */
  label: string;
  /** One sentence on what it is based on. */
  detail: string;
  /** Pacific day it is about, YYYY-MM-DD. */
  date: string;
  /** "2:45 PM", only when scheduled. */
  time: string | null;
};

const MS_PER_MINUTE = 60_000;
const NOON_UTC_HOUR = 12;
const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: FEDEX_PICKUP.timeZone, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

function pacific(at: number): { day: string; minutes: number } {
  const parts = dayFormat.formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const noon = (day: string) => new Date(`${day}T${NOON_UTC_HOUR}:00:00Z`);
function shiftDay(day: string, by: number): string {
  const date = noon(day);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

const isRegularDay = (day: string) =>
  (FEDEX_PICKUP.days as readonly number[]).includes(noon(day).getUTCDay()) && !FEDEX_HOLIDAYS.has(day);

function lastRegularDay(before: string): string {
  let day = shiftDay(before, -1);
  while (!isRegularDay(day)) day = shiftDay(day, -1);
  return day;
}

/** The moment a Pacific clock shows this day and minute. */
export function pacificTime(day: string, minutes: number): number {
  const wanted = Date.parse(`${day}T00:00:00Z`) + minutes * MS_PER_MINUTE;
  let at = wanted;
  // Twice, so a guess on the far side of a clock change settles.
  for (let pass = 0; pass < 2; pass += 1) {
    const shown = pacific(at);
    at += wanted - (Date.parse(`${shown.day}T00:00:00Z`) + shown.minutes * MS_PER_MINUTE);
  }
  return at;
}

function clock(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export const PICKUP_TIME = clock(FEDEX_PICKUP.pickupMinutes);
const CUTOFF = clock(FEDEX_PICKUP.cutoffMinutes);
const NOT_CONFIRMED = "FedEx pickup not confirmed";

export function unknownPickup(detail: string, now = Date.now()): PickupStatus {
  return { state: "unconfirmed", label: NOT_CONFIRMED, detail, date: pacific(now).day, time: null };
}

export function pickupStatus(labels: readonly PickupLabel[], now = Date.now()): PickupStatus {
  const today = pacific(now);
  if (!isRegularDay(today.day)) {
    return unknownPickup("The automatic pickup rule isn’t known for weekends or FedEx holidays.", now);
  }
  if (today.minutes >= FEDEX_PICKUP.resetMinutes) {
    return { state: "none", label: "No more FedEx pickup today", date: today.day, time: null,
      detail: `The ${PICKUP_TIME} pickup time has passed. The next day’s status shows from midnight.` };
  }
  const yesterday = shiftDay(today.day, -1);
  // After a weekend or holiday, whether earlier labels carry over isn't known: only today's are sure.
  const from = isRegularDay(yesterday) ? pacificTime(yesterday, FEDEX_PICKUP.cutoffMinutes) : pacificTime(today.day, 0) - 1;
  const to = pacificTime(today.day, FEDEX_PICKUP.cutoffMinutes);
  const lag = FEDEX_PICKUP.uploadLagMinutes * MS_PER_MINUTE;
  const inside = (at: number) => at > from && at <= to;
  // An uploaded label was bought at some point in the lag before its upload.
  const certain = (label: PickupLabel) => inside(label.boughtAt) && (label.exact || label.boughtAt - lag > from);
  const possible = (label: PickupLabel) => inside(label.boughtAt) || (!label.exact && inside(label.boughtAt - lag));

  const ours = labels.filter((label) => label.account === FEDEX_PICKUP.account);
  if (ours.some((label) => !label.voided && certain(label))) {
    return {
      state: "scheduled", label: `FedEx pickup ${PICKUP_TIME}`, date: today.day, time: PICKUP_TIME,
      detail: `Expected today: a FedEx ${FEDEX_PICKUP.account} label was made in time. FedEx doesn’t send a confirmation.`,
    };
  }
  if (ours.some((label) => label.voided && possible(label))) {
    return unknownPickup(`The FedEx ${FEDEX_PICKUP.account} label for today was voided.`, now);
  }
  if (ours.some(possible)) {
    return unknownPickup(`A FedEx ${FEDEX_PICKUP.account} label was uploaded close to the ${CUTOFF} cutoff.`, now);
  }
  const carriedFrom = pacificTime(lastRegularDay(today.day), FEDEX_PICKUP.cutoffMinutes);
  if (from > carriedFrom && ours.some((label) => !label.voided && label.boughtAt > carriedFrom && label.boughtAt <= from)) {
    return unknownPickup(`A FedEx ${FEDEX_PICKUP.account} label was made over the weekend or holiday. Whether it brings a pickup today isn’t known.`, now);
  }
  if (labels.some((label) => label.account === null && !label.voided && possible(label))) {
    return unknownPickup("A FedEx label was added, but it doesn’t show which account it was bought on.", now);
  }
  return today.minutes < FEDEX_PICKUP.cutoffMinutes
    ? { state: "none", label: "No FedEx pickup yet", date: today.day, time: null,
        detail: `No FedEx ${FEDEX_PICKUP.account} label is recorded for today. One made by ${CUTOFF} brings the ${PICKUP_TIME} pickup.` }
    : { state: "none", label: "No FedEx pickup today", date: today.day, time: null,
        detail: `No FedEx ${FEDEX_PICKUP.account} label is recorded as made by ${CUTOFF}. Pickups booked by hand aren’t included.` };
}
