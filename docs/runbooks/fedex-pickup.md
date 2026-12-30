# FedEx pickup tag

Last verified: 2026-12-28 (local tests and a local preview, not yet on the live site)

The tag in the corner of every signed-in page says whether FedEx is expected today.
The rule and its numbers are in `config/fedex-pickup.ts`; the logic is in `lib/fedex-pickup.ts`.

- **Expected:** a label made on the pickup account inside the window. FedEx never confirms these pickups, so this is the rule's answer, not FedEx's.
- **Not confirmed:** the records can't settle it, such as a FedEx label that doesn't show its account, a voided label, an upload right at the cutoff, or a day the rule isn't known for.

- **After 3:30 PM:** that day's pickup stops showing until midnight, on the website and in both apps, which read the same status.

To check whether a pickup really happened, look at the tracking of that day's packages for a "Picked up" scan. On December 28 and 29, 2026 it was at 2:46 PM.

## Where the records come from

`label-purchases-<mode>` holds one row per tracking number, so saving twice changes nothing.

1. Uploading a label PDF to an order or to Quick Labels reads the account from the label's own text. No AI.
2. `/label-report` (or `POST /api/shipping/label-purchases`) records where and when a label was bought. A report wins over what was read from the file. It never buys anything.
3. Buying or voiding through the dashboard's own FedEx dialog.

An order with a reported label can't be sent to the Shipping chat to buy again, even if its PDF never uploaded.

## Reading it from another app

`GET /api/shipping/fedex-pickup-status` with a signed-in session returns:

`{ state: "scheduled" | "none" | "unconfirmed", label, detail, date, time }`

Show `label`, and `detail` on hover. If the request fails, show "FedEx pickup not confirmed", never the last answer. Pickups booked by hand are not included.

## If FedEx changes the number on its labels

Uploads then record no account and the tag says "not confirmed". Compare the `CAD:` number on a new label and update `FEDEX_LABEL_SYSTEMS`.

## Once a year

Add the new year's closures to `FEDEX_HOLIDAYS` from FedEx's holiday schedule.

## Not known (asked the Shipping chat, 2026-12-28)

Weekends, holidays, whether a weekend label carries to Monday, and whether voiding a label cancels the pickup. The tag says "not confirmed" for these.
