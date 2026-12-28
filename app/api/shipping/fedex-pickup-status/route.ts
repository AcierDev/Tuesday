import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/accounts/http";
import { currentPickupStatus } from "@/lib/label-purchases/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Today's FedEx pickup, for the corner tag here and in the Mac app. No order or account details. */
export async function GET() {
  return NextResponse.json(await currentPickupStatus(), { headers: NO_STORE });
}
