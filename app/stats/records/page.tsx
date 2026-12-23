"use client";

import { useMemo } from "react";

import { StatTile, useStatsSummary } from "@/lib/stats-shared";
import { computeRecords } from "@/lib/stats-math";

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🧩 PAGE                                                              ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

export default function RecordsPage() {
  const { data: summary, loading, error } = useStatsSummary();

  const records = useMemo(() => {
    if (!summary) return null;

    // Lifetime count and first day cover every item carrying a completedAt;
    // the day buckets count Done items only (server summary).
    return computeRecords(summary);
  }, [summary]);

  return (
    <>
      <header className="mb-6">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
          Records & streaks
        </p>
        <h2 className="mt-1 heading-page">
          {records ? `${records.total} items shipped lifetime` : "—"}
        </h2>
        {records?.firstShipped && (
          <p className="mt-1 text-xs text-slate-400">
            Since {records.firstShipped}
          </p>
        )}
      </header>

      {(loading || error) && (
        <p className="text-xs text-slate-400 mb-4">
          {loading ? "Loading…" : "Failed to load."}
        </p>
      )}

      <section className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
        <StatTile
          label="Best day"
          value={records?.bestDay ? `${records.bestDay.count} items` : "—"}
          sublabel={records?.bestDay?.date ?? undefined}
          tone="good"
        />
        <StatTile
          label="Best week"
          value={records?.bestWeek ? `${records.bestWeek.count} items` : "—"}
          sublabel={
            records?.bestWeek
              ? `week of ${records.bestWeek.weekStart}`
              : undefined
          }
          tone="good"
        />
        <StatTile
          label="Best month"
          value={records?.bestMonth ? `${records.bestMonth.count} items` : "—"}
          sublabel={records?.bestMonth?.month ?? undefined}
          tone="good"
        />
        <StatTile
          label="Current streak"
          value={`${records?.currentStreak ?? 0} d`}
          sublabel="consecutive active days"
          tone={(records?.currentStreak ?? 0) > 0 ? "good" : "neutral"}
        />
        <StatTile
          label="Longest streak"
          value={`${records?.longestStreak ?? 0} d`}
          sublabel="consecutive active days"
        />
        <StatTile
          label="Lifetime total"
          value={`${records?.total ?? 0} items`}
          sublabel="shipped"
        />
      </section>
    </>
  );
}
