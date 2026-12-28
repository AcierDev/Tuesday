import { NextResponse } from "next/server";
import { FEDEX_PICKUP, LABEL_REPORT_LIMITS } from "@/config/fedex-pickup";
import { AccountInputError } from "@/lib/accounts/admin";
import { fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { readLabelReport } from "@/lib/label-purchases/report";
import { currentPickupStatus } from "@/lib/label-purchases/status";
import { labelPurchaseStore } from "@/lib/label-purchases/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LOOKBACK_MS = FEDEX_PICKUP.lookbackDays * 24 * 60 * 60_000;

async function answer(action: () => Promise<Response>): Promise<Response> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof AccountInputError) return fail(error.message, HTTP.badRequest);
    if (error instanceof SyntaxError) return fail("Invalid request.", HTTP.badRequest);
    console.error(`Label report failed: ${error instanceof Error ? error.name : "unknown error"}`);
    return fail("Could not save that. Try again in a moment.", HTTP.unavailable);
  }
}

const current = async () => ({
  labels: await labelPurchaseStore().since(Date.now() - LOOKBACK_MS, LABEL_REPORT_LIMITS.listed),
  pickup: await currentPickupStatus(),
});

export const GET = () => answer(async () => NextResponse.json(await current(), { headers: NO_STORE }));

/** Records labels already bought elsewhere. Repeating a report is harmless. */
export const POST = (request: Request) => answer(async () => {
  const raw = await request.text();
  if (raw.length > LABEL_REPORT_LIMITS.maxBodyBytes) return fail("That is too long.", HTTP.tooLarge);
  const labels = readLabelReport(JSON.parse(raw));
  for (const label of labels) await labelPurchaseStore().report(label);
  return NextResponse.json({ saved: labels.map((label) => label.trackingNumber), ...(await current()) }, { headers: NO_STORE });
});
