import { NextResponse } from "next/server";

import { buildStatsPage, STATS_PAGES } from "@/lib/server/stats-pages";
import type { StatsPage } from "@/lib/server/stats-pages/blocks";
import { livePageSources } from "@/lib/server/stats-pages/sources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESPONSE_HEADERS = { "Cache-Control": "private, no-store" };

// Every stats page at its usual range, so the app has them all before they
// are opened. A page that fails is left out and the app asks for it alone.
export async function GET(request: Request) {
  const sources = livePageSources(new URL(request.url).searchParams.get("fresh") === "1");
  const pages: Record<string, StatsPage> = {};
  await Promise.all(
    Object.keys(STATS_PAGES).map(async (key) => {
      try {
        const page = await buildStatsPage(key, sources);
        if (page) pages[key] = page;
      } catch (error) {
        console.error(`Failed to build stats page "${key}"`, error);
      }
    })
  );
  return NextResponse.json({ pages }, { headers: RESPONSE_HEADERS });
}
