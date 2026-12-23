import { NextResponse } from "next/server";

import { buildStatsPage, UnknownRangeError } from "@/lib/server/stats-pages";
import { livePageSources } from "@/lib/server/stats-pages/sources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESPONSE_HEADERS = { "Cache-Control": "private, no-store" };
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

// One stats page for the app, optionally at another time range.
export async function GET(request: Request, { params }: { params: Promise<{ page: string }> }) {
  const { page: key } = await params;
  const { searchParams } = new URL(request.url);
  try {
    const page = await buildStatsPage(key, livePageSources(searchParams.get("fresh") === "1"), searchParams.get("range"));
    return page
      ? NextResponse.json(page, { headers: RESPONSE_HEADERS })
      : NextResponse.json({ error: "Unknown stats page" }, { status: HTTP_NOT_FOUND });
  } catch (error) {
    if (error instanceof UnknownRangeError) return NextResponse.json({ error: error.message }, { status: HTTP_BAD_REQUEST });
    console.error(`Failed to build stats page "${key}"`, error);
    return NextResponse.json({ error: "Failed to compute stats" }, { status: HTTP_SERVER_ERROR });
  }
}
