"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { useOrderStore } from "@/stores/useOrderStore";
import { ItemStatus } from "@/typings/types";
import { STATUS_COLORS } from "@/typings/constants";
import { computeTotalDebt, laDayKey, shiftDayKey } from "@/lib/debt-metrics";
import {
  parseSquareSize,
  RECENCY_WEIGHTED_FORECAST,
  recentGluedWindow,
  summarizeGluedForecast,
} from "@/lib/production-metrics";
import {
  fetchSharedJson,
  invalidateStatsCaches,
  useGluedStats,
  useHealthScore,
  useLaToday,
} from "@/lib/stats-shared";
import { useAfterBoardBoot } from "@/lib/deferred-boot";
import { MiniSparkline } from "@/components/orders/MiniSparkline";
import { cn } from "@/utils/functions";
import { orderBoardStatus } from "@/lib/order-wip";

const STATUS_SHORT_LABELS: Partial<Record<ItemStatus, string>> = {
  [ItemStatus.Packaging]: "Pack",
  [ItemStatus.At_The_Door]: "Door",
};

const SECTION_COUNTER_ORDER: ItemStatus[] = [
  ItemStatus.New,
  ItemStatus.OnDeck,
  ItemStatus.Packaging,
  ItemStatus.At_The_Door,
];

const HEALTH_GOOD_THRESHOLD = 85;
const HEALTH_BAD_THRESHOLD = 60;
const DEBT_HISTORY_DAYS = 30;
const DEBT_GREEN_MAX = 5;
const DEBT_YELLOW_MAX = 15;

const BACKLOG_STATUSES: ReadonlySet<string> = new Set([
  ItemStatus.New,
  ItemStatus.OnDeck,
  ItemStatus.Wip,
]);
const BACKLOG_ROUND_TO = 100;

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 📉 SNAPSHOT SPARKLINES — one shared request per URL                  ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

// The nav mounts on every page (and remounts on layout changes / StrictMode),
// which fired each snapshot GET twice per /orders load. fetchSharedJson shares
// one request per URL with every other stats consumer and reuses it for a few
// minutes — the server caches these for 5 minutes anyway.
const SNAPSHOT_SPARKLINE_TTL_MS = 5 * 60_000;
const EMPTY_HISTORY: number[] = [];

type SnapshotSeriesResponse = {
  series: Record<string, number | null | string | boolean>[];
};

async function fetchSnapshotSeries(
  url: string,
  field: "totalDebt" | "squares"
): Promise<(number | null)[]> {
  const json = await fetchSharedJson<SnapshotSeriesResponse>(url, {
    ttlMs: SNAPSHOT_SPARKLINE_TTL_MS,
  });
  return json.series.map((p) =>
    typeof p[field] === "number" ? (p[field] as number) : null
  );
}

// Days before the first-ever snapshot come back null; the sparkline only
// plots recorded history.
function recordedValues(series: (number | null)[]): number[] {
  return series.filter((v): v is number => v !== null);
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🔮 FORECAST DAILY LOCK — held stable until 00:05 LA each day          ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const STABLE_FORECAST_STORAGE_KEY = "nav-forecast-stable-v1";
const FORECAST_REFRESH_OFFSET_MIN = 5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Day key (YYYY-MM-DD, LA-local) that owns the current forecast value. The
// boundary is 00:05 LA, so between 00:00 and 00:05 we still report yesterday.
function getForecastDayKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const today = laDayKey(now);
  if (hour === 0 && minute < FORECAST_REFRESH_OFFSET_MIN) {
    return shiftDayKey(today, -1);
  }
  return today;
}

function msUntilNextForecastRefresh(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) =>
    Number(parts.find((p) => p.type === t)?.value ?? "0");
  const sinceMidnightMs =
    (get("hour") * 3600 + get("minute") * 60 + get("second")) * 1000;
  const offsetMs = FORECAST_REFRESH_OFFSET_MIN * 60_000;
  if (sinceMidnightMs < offsetMs) return offsetMs - sinceMidnightMs;
  return MS_PER_DAY - sinceMidnightMs + offsetMs;
}

function formatSquaresK(squares: number): string {
  if (squares < 1000) return squares.toString();
  return (squares / 1000).toFixed(1) + "k";
}

export function NavSectionCounters() {
  const items = useOrderStore((state) => state.items);
  const pathname = usePathname();
  const router = useRouter();

  const statusCounts = useMemo(() => {
    const counts = {} as Record<ItemStatus, number>;
    for (const status of Object.values(ItemStatus)) counts[status] = 0;
    for (const item of items || []) {
      const section = orderBoardStatus(item.status);
      if (counts[section] !== undefined) counts[section] += 1;
    }
    return counts;
  }, [items]);

  const handleStatusClick = (status: ItemStatus) => {
    const sectionId = `section-${status.toLowerCase().replace(/\s+/g, "-")}`;
    if (pathname === "/orders") {
      document
        .getElementById(sectionId)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      router.push(`/orders#${sectionId}`);
    }
  };

  return (
    <div className="px-1 py-2 flex flex-col items-center gap-1.5">
      {SECTION_COUNTER_ORDER.map((status) => {
        const color = STATUS_COLORS[status] || "gray-400";
        const count = statusCounts[status] ?? 0;
        const label = STATUS_SHORT_LABELS[status] ?? status;
        return (
          <button
            key={status}
            type="button"
            onClick={() => handleStatusClick(status)}
            className={cn(
              "flex flex-col items-center justify-center w-16 h-14 rounded-lg px-1 select-none glass-surface transition-transform duration-200 ease-out hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 cursor-pointer",
              `text-${color} dark:text-${color}`
            )}
            title={`${status}: ${count}`}
          >
            <span className="text-[18.4px] font-bold leading-none">{count}</span>
            <span className="mt-0.5 w-full truncate text-center text-[9.2px] font-medium uppercase tracking-wide opacity-80">
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function NavMetricsBadges() {
  const items = useOrderStore((state) => state.items);
  // Held items are paused: excluded from debt and backlog everywhere (stats
  // pages, snapshots, health), so the nav matches them.
  const totalDebt = useMemo(() => {
    if (!items) return 0;
    const active = items.filter(
      (i) =>
        i.status !== ItemStatus.Done &&
        i.status !== ItemStatus.Hidden &&
        !i.onHold
    );
    return computeTotalDebt(active);
  }, [items]);

  const backlogSquares = useMemo(() => {
    if (!items) return null;
    let total = 0;
    for (const item of items) {
      if (!BACKLOG_STATUSES.has(item.status) || item.onHold) continue;
      const parsed = parseSquareSize(item.size);
      if (!parsed) continue;
      total += parsed.squares;
    }
    return Math.round(total / BACKLOG_ROUND_TO) * BACKLOG_ROUND_TO;
  }, [items]);

  // Server-backed badges (health, glue pace, snapshot sparklines) wait for
  // the board's first load and an idle moment; until then they show the same
  // loading state they always showed while their requests were in flight.
  const statsReady = useAfterBoardBoot();
  return statsReady ? (
    <NavMetricsLiveBadges totalDebt={totalDebt} backlogSquares={backlogSquares} />
  ) : (
    <NavMetricsBadgesView
      healthScore={null}
      totalDebt={totalDebt}
      debtHistory={EMPTY_HISTORY}
      backlogSquares={backlogSquares}
      backlogHistory={EMPTY_HISTORY}
      stableForecast={null}
      gluedToday={null}
    />
  );
}

function NavMetricsLiveBadges({
  totalDebt,
  backlogSquares,
}: {
  totalDebt: number;
  backlogSquares: number | null;
}) {
  // Server-computed: the nav used to pull every item (Done included) plus
  // 5,000 activities on every page and rebuild glue events on each planner
  // drag. Health is one small response; glued shares the planner's cached
  // recent window.
  const { data: health } = useHealthScore();
  const healthScore = health?.total ?? null;
  const today = useLaToday();
  const { data: gluedRecent } = useGluedStats(recentGluedWindow(today));

  const gluedStats = useMemo(() => {
    if (!gluedRecent) return null;
    const todayEvents = gluedRecent.events.filter((e) => e.dayKey === today);
    const todaySquares = todayEvents.reduce((s, e) => s + e.squares, 0);
    return {
      today: { squares: todaySquares, orders: todayEvents.length },
      forecastPerDay: summarizeGluedForecast(gluedRecent.buckets, today)
        .weightedAvgActive,
    };
  }, [gluedRecent, today]);

  const gluedToday = gluedStats?.today ?? null;
  const liveForecastPerDay = gluedStats?.forecastPerDay ?? null;

  // Forecast is locked to a per-day snapshot that rotates at 00:05 LA. We
  // capture the live value the first time it loads each day, persist it,
  // and ignore subsequent intra-day changes.
  const [stableForecast, setStableForecast] = useState<number | null>(null);

  useEffect(() => {
    if (liveForecastPerDay === null) return;
    const today = getForecastDayKey();
    try {
      const raw = window.localStorage.getItem(STABLE_FORECAST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { dayKey: string; value: number };
        if (parsed.dayKey === today && typeof parsed.value === "number") {
          setStableForecast(parsed.value);
          return;
        }
      }
    } catch {
      // ignore corrupted cache
    }
    const value = Math.round(liveForecastPerDay);
    try {
      window.localStorage.setItem(
        STABLE_FORECAST_STORAGE_KEY,
        JSON.stringify({ dayKey: today, value })
      );
    } catch {
      // storage unavailable; fall through with in-memory value
    }
    setStableForecast(value);
  }, [liveForecastPerDay]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule() {
      timer = setTimeout(() => {
        try {
          window.localStorage.removeItem(STABLE_FORECAST_STORAGE_KEY);
        } catch {
          // ignore
        }
        setStableForecast(null);
        invalidateStatsCaches();
        schedule();
      }, msUntilNextForecastRefresh());
    }
    schedule();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  const [debtHistory, setDebtHistory] = useState<number[]>([]);
  const [backlogHistory, setBacklogHistory] = useState<number[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetchSnapshotSeries(
      `/api/debt-snapshots?days=${DEBT_HISTORY_DAYS}`,
      "totalDebt"
    )
      .then((series) => {
        if (!cancelled) setDebtHistory(recordedValues(series));
      })
      .catch((err) => console.error("Failed to load debt snapshots", err));
    fetchSnapshotSeries(
      `/api/backlog-snapshots?days=${DEBT_HISTORY_DAYS}`,
      "squares"
    )
      .then((series) => {
        if (!cancelled) setBacklogHistory(recordedValues(series));
      })
      .catch((err) => console.error("Failed to load backlog snapshots", err));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <NavMetricsBadgesView
      healthScore={healthScore}
      totalDebt={totalDebt}
      debtHistory={debtHistory}
      backlogSquares={backlogSquares}
      backlogHistory={backlogHistory}
      stableForecast={stableForecast}
      gluedToday={gluedToday}
    />
  );
}

type NavMetricsBadgesViewProps = {
  healthScore: number | null;
  totalDebt: number;
  debtHistory: number[];
  backlogSquares: number | null;
  backlogHistory: number[];
  stableForecast: number | null;
  gluedToday: { squares: number; orders: number } | null;
};

function NavMetricsBadgesView({
  healthScore,
  totalDebt,
  debtHistory,
  backlogSquares,
  backlogHistory,
  stableForecast,
  gluedToday,
}: NavMetricsBadgesViewProps) {
  return (
    <div className="px-1 py-2 flex flex-col items-center gap-1.5">
      <Link
        href="/stats/health"
        className={cn(
          "flex flex-col items-center justify-center w-16 h-20 rounded-xl px-1 py-1 select-none glass-surface cursor-pointer transition hover:scale-[1.04] hover:border-white/30",
          healthScore === null
            ? "text-slate-400"
            : healthScore >= HEALTH_GOOD_THRESHOLD
              ? "text-emerald-500 dark:text-emerald-400"
              : healthScore < HEALTH_BAD_THRESHOLD
                ? "text-red-500 dark:text-red-400"
                : "text-amber-500 dark:text-amber-400"
        )}
        title={
          healthScore === null
            ? "Health score loading…"
            : `Health score: ${healthScore}/100 — click for breakdown`
        }
      >
        <span className="text-[8px] font-medium uppercase tracking-wide opacity-80">
          Health
        </span>
        <span className="mt-0.5 text-lg font-bold leading-none tabular-nums">
          {healthScore ?? "—"}
        </span>
        <span className="text-[7px] font-medium uppercase tracking-wide opacity-60">
          /100
        </span>
        <MiniSparkline
          data={debtHistory.map((d) => -d)}
          width={52}
          height={13}
          className="mt-1 opacity-70"
        />
      </Link>
      <Link
        href="/stats/debt"
        className={cn(
          "flex flex-col items-center justify-center w-16 h-20 rounded-xl px-1 py-1 select-none glass-surface cursor-pointer transition hover:scale-[1.04] hover:border-white/30",
          totalDebt <= DEBT_GREEN_MAX
            ? "text-emerald-500 dark:text-emerald-400"
            : totalDebt <= DEBT_YELLOW_MAX
              ? "text-amber-500 dark:text-amber-400"
              : "text-red-500 dark:text-red-400"
        )}
        title={`Total overdue debt: ${totalDebt} day${totalDebt === 1 ? "" : "s"} — click for details`}
      >
        <span className="text-[8px] font-medium uppercase tracking-wide opacity-80">
          Time Debt
        </span>
        <span className="mt-0.5 text-lg font-bold leading-none tabular-nums">
          {totalDebt > 0 ? `−${totalDebt}` : "0"}
        </span>
        <span className="text-[7px] font-medium uppercase tracking-wide opacity-60">
          days
        </span>
        <MiniSparkline
          data={debtHistory}
          width={52}
          height={13}
          className="mt-1 opacity-70"
        />
      </Link>
      <Link
        href="/stats/backlog"
        className={cn(
          "flex flex-col items-center justify-center w-16 h-20 rounded-xl px-1 py-1 select-none glass-surface cursor-pointer transition hover:scale-[1.04] hover:border-white/30",
          backlogSquares && backlogSquares > 0
            ? "text-sky-500 dark:text-sky-400"
            : "text-slate-400"
        )}
        title={
          backlogSquares === null
            ? "Backlog squares loading…"
            : `Backlog: ~${backlogSquares.toLocaleString()} squares across New / On Deck / WIP — click for details`
        }
      >
        <span className="text-[8px] font-medium uppercase tracking-wide opacity-80">
          Backlog
        </span>
        <span className="mt-0.5 text-lg font-bold leading-none tabular-nums">
          {backlogSquares === null ? "—" : formatSquaresK(backlogSquares)}
        </span>
        <span className="text-[7px] font-medium uppercase tracking-wide opacity-60">
          squares
        </span>
        <MiniSparkline
          data={backlogHistory}
          width={52}
          height={13}
          className="mt-1 opacity-70"
        />
      </Link>
      <Link
        href="/stats/glued"
        className={cn(
          "flex flex-col items-center justify-center w-16 h-14 rounded-xl px-1 py-1.5 select-none glass-surface cursor-pointer transition hover:scale-[1.04] hover:border-white/30",
          stableForecast && stableForecast > 0
            ? "text-violet-500 dark:text-violet-400"
            : "text-slate-400"
        )}
        title={
          stableForecast === null
            ? "Forecast loading…"
            : `Recency-weighted glue pace: ${stableForecast.toLocaleString()} sq / working day (last ${RECENCY_WEIGHTED_FORECAST.lookbackDays}d, recent ${RECENCY_WEIGHTED_FORECAST.recentWindowDays}d weighted ${RECENCY_WEIGHTED_FORECAST.recentWeight}×). Locked daily; refreshes 00:05 LA.`
        }
      >
        <span className="text-[8px] font-medium uppercase tracking-wide opacity-80">
          Forecast
        </span>
        <span className="mt-0.5 text-lg font-bold leading-none tabular-nums">
          {stableForecast === null || stableForecast === 0
            ? "—"
            : stableForecast.toLocaleString()}
        </span>
        <span className="text-[7px] font-medium uppercase tracking-wide opacity-60">
          sq/day
        </span>
      </Link>
      <Link
        href="/stats/glued"
        className={cn(
          "flex flex-col items-center justify-center w-16 h-14 rounded-xl px-1 py-1 select-none glass-surface cursor-pointer transition hover:scale-[1.04] hover:border-white/30",
          gluedToday && gluedToday.squares > 0
            ? "text-emerald-500 dark:text-emerald-400"
            : "text-slate-400"
        )}
        title={
          gluedToday === null
            ? "Glued today loading…"
            : `Glued today: ${gluedToday.squares} square${gluedToday.squares === 1 ? "" : "s"} across ${gluedToday.orders} order${gluedToday.orders === 1 ? "" : "s"}`
        }
      >
        <span className="text-[8px] font-medium uppercase tracking-wide opacity-80">
          Glued
        </span>
        <span className="mt-0.5 text-lg font-bold leading-none tabular-nums">
          {!gluedToday || gluedToday.squares === 0
            ? "—"
            : gluedToday.squares.toLocaleString()}
        </span>
        <span className="text-[7px] font-medium uppercase tracking-wide opacity-60">
          today
        </span>
      </Link>
    </div>
  );
}
