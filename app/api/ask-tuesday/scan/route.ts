import { ASK_TUESDAY } from "@/config/ask-tuesday";
import { handleTuesdayScan, sharedResult } from "@/lib/ask-tuesday/scan";
import { authorizeRequest } from "@/lib/accounts/session";
import { readTuesdaySnapshot } from "@/lib/ask-tuesday/server";
import type { TuesdayScanResponse } from "@/lib/ask-tuesday/types";
import { readServerTuesdayMonitorHealth } from "@/lib/server/tuesday-monitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sharedScan = sharedResult<TuesdayScanResponse>(ASK_TUESDAY.scanCacheTtlMs);

export const GET = (request: Request) => handleTuesdayScan(request, {
  authorize: authorizeRequest,
  load: readTuesdaySnapshot,
  now: () => new Date().toISOString(),
  monitor: readServerTuesdayMonitorHealth,
  shared: sharedScan,
});
