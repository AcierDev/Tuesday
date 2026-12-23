import { NextResponse } from "next/server";

import { getDb } from "@/app/api/db/connect";
import { readBuyerPhotos } from "@/lib/etsy/buyer-photos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Etsy profile pictures for orders on the board, by receipt number. */
export async function GET() {
  return NextResponse.json(await readBuyerPhotos(await getDb()), { headers: { "Cache-Control": "private, no-store" } });
}
