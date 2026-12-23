import { getDeliveryBriefing } from "@/lib/server/delivery-briefing";
import { loadGlued } from "@/lib/server/glued-stats";
import { loadBacklogSeries, loadDebtSeries } from "@/lib/server/snapshot-series";
import { getStatsItems, getStatusActivities, getTrackerSummaries } from "@/lib/server/stats-dataset";
import { createTtlCache } from "@/lib/server/ttl-cache";

import type { PageSources } from ".";

// Windows are read once and shared by every page that asks for the same days.
const WINDOW_TTL_MS = 30_000;
const FRESH_JOIN_WINDOW_MS = 500;
// Days move on, so old windows are dropped before they pile up.
const MAX_WINDOWS = 40;
// The overview never waits longer than this for the briefing, which can be
// writing itself for the first time today.
const BRIEFING_WAIT_MS = 4_000;

const windowed = <T>(load: (start: string, end: string) => Promise<T>) => {
  const cache = createTtlCache<string, T>(
    (key) => { const [start = "", end = ""] = key.split("|"); return load(start, end); },
    { ttlMs: WINDOW_TTL_MS, freshJoinWindowMs: FRESH_JOIN_WINDOW_MS }
  );
  const held = new Set<string>();
  return (fresh: boolean) => (start: string, end: string) => {
    const key = `${start}|${end}`;
    if (!held.has(key) && held.size >= MAX_WINDOWS) {
      cache.invalidate();
      held.clear();
    }
    held.add(key);
    return cache.get(key, { fresh });
  };
};
const glued = windowed(loadGlued);
const debt = windowed(loadDebtSeries);
const backlog = windowed(loadBacklogSeries);

async function briefing() {
  let timer: NodeJS.Timeout | undefined;
  const wait = new Promise<{ report: null; pending: true }>((resolve) => { timer = setTimeout(() => resolve({ report: null, pending: true }), BRIEFING_WAIT_MS); });
  try {
    return await Promise.race([getDeliveryBriefing(), wait]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const livePageSources = (fresh = false): PageSources => ({
  items: () => getStatsItems({ fresh }),
  statusActivities: () => getStatusActivities({ fresh }),
  trackers: () => getTrackerSummaries({ fresh }),
  glued: glued(fresh),
  debt: debt(fresh),
  backlog: backlog(fresh),
  briefing,
});
