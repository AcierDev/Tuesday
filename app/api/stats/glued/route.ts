import { NextResponse } from "next/server";

import { dayDiffKeys, laDayKey, shiftDayKey } from "@/lib/debt-metrics";
import { loadGlued } from "@/lib/server/glued-stats";

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ ⚙️ CONFIG                                                            ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const DEFAULT_DAYS = 30;
const MAX_DAYS = 730;
const CACHE_CONTROL = "public, s-maxage=30, stale-while-revalidate=120";

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 📤 GET — server-computed glued events + daily buckets                ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const startParam = searchParams.get("start");
    const endParam = searchParams.get("end");
    const today = laDayKey();

    let start: string;
    let end: string;
    let days: number;
    if (startParam && endParam) {
      end = endParam;
      const requestedDays = dayDiffKeys(startParam, endParam) + 1;
      days = Math.min(Math.max(requestedDays, 1), MAX_DAYS);
      start = shiftDayKey(end, -(days - 1));
    } else {
      const requested = parseInt(
        searchParams.get("days") || `${DEFAULT_DAYS}`,
        10
      );
      days = Math.min(Math.max(requested, 1), MAX_DAYS);
      end = today;
      start = shiftDayKey(end, -(days - 1));
    }

    const { events, buckets } = await loadGlued(start, end);

    return NextResponse.json(
      { events, buckets, range: { start, end, days } },
      { headers: { "Cache-Control": CACHE_CONTROL } }
    );
  } catch (error) {
    console.error("Failed to compute glued stats", error);
    return NextResponse.json(
      { error: "Failed to compute glued stats" },
      { status: 500 }
    );
  }
}
