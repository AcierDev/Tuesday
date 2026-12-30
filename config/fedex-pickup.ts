// When FedEx comes without being asked. Source: the Shipping SOP, "Automatic
// pickup for My Account-583" (Akiva, December 2 and 22, 2026).

export const FEDEX_PICKUP = {
  timeZone: "America/Los_Angeles",
  /** The FedEx account whose labels bring the truck. */
  account: "583",
  /** A label made after this the day before, and by this on the day, counts. */
  cutoffMinutes: 13 * 60,
  pickupMinutes: 14 * 60 + 45,
  /** From here on, the tag stops showing that day's pickup (Akiva, December 29, 2026). */
  resetMinutes: 15 * 60 + 30,
  /** An uploaded label's purchase time is only known to be shortly before the upload. */
  uploadLagMinutes: 30,
  /** Weekdays the rule is known to hold (0 is Sunday). */
  days: [1, 2, 3, 4, 5],
  /** How far back labels are read. */
  lookbackDays: 7,
} as const;

/**
 * FedEx prints a system number (CAD) on each label it makes, which differs per
 * account. These are not account numbers. Checked against saved labels from both.
 */
export const FEDEX_LABEL_SYSTEMS: Readonly<Record<string, string>> = {
  "261555749": "583",
  "261635767": "125",
};

export const FEDEX_PICKUP_POLL_MS = 60_000;

/** Where a label can be bought. `account` is what the pickup rule looks at. */
export const LABEL_SOURCES = [
  { id: "fedex-583", label: "FedEx 583", account: "583" },
  { id: "fedex-125", label: "FedEx 125", account: "125" },
  { id: "etsy", label: "Etsy", account: "etsy" },
  { id: "pirate-ship", label: "Pirate Ship", account: "pirate-ship" },
  { id: "other", label: "Somewhere else", account: "other" },
] as const;

export const LABEL_REPORT_LIMITS = { maxTracking: 20, maxAgeDays: 14, maxBodyBytes: 10_000, listed: 30, clockSkewMs: 5 * 60_000 } as const;

/**
 * Days FedEx is usually closed or changes its hours for a holiday. The tag says
 * "not confirmed" on these. Add each new year; FedEx had not published 2027 when
 * this was written, so check these against its schedule.
 */
export const FEDEX_HOLIDAYS: ReadonlySet<string> = new Set([
  "2026-12-25", "2027-01-01", "2027-05-31", "2027-07-05", "2027-09-06", "2027-11-25",
]);
