import { NextResponse } from "next/server";

import { laDayKey } from "@/lib/debt-metrics";
import { reportingAccess } from "@/lib/reporting/auth";
import { buildWeeklyReport } from "@/lib/reporting/weekly-report";
import { parseCompletedWindow } from "@/lib/reporting/window";
import { weeklyPage } from "@/lib/server/stats-pages/weekly";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const access = reportingAccess(request.headers.get("authorization"), "read");
  if (access !== "allowed") {
    return NextResponse.json(
      { error: access === "unconfigured" ? "Reporting read token is not configured." : "Unauthorized." },
      { status: access === "unconfigured" ? 503 : 401, headers: NO_STORE }
    );
  }

  const params = new URL(request.url).searchParams;
  let current;
  try {
    current = parseCompletedWindow(params.get("start"), params.get("end"), laDayKey());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid date range." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const report = await buildWeeklyReport(current);
    // ?as=page gives the app the same report as ready-made parts.
    return NextResponse.json(params.get("as") === "page" ? weeklyPage(report) : report, { headers: NO_STORE });
  } catch (error) {
    console.error("Failed to build weekly report", error);
    return NextResponse.json({ error: "Weekly report is temporarily unavailable." },
      { status: 503, headers: NO_STORE });
  }
}
