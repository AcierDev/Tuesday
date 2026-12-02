"use client";

import { useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { findHolidayClosures } from "@/lib/company-calendar";
import type { CalendarNote } from "@/lib/company-calendar-entries";
import { calendarDate, calendarSpan, calendarTime } from "./calendar-format";

export function CalendarFinder({ now, notes, onJump }: {
  now: number;
  notes: CalendarNote[];
  onJump: (date: string, entryId?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searchActive = terms.length > 0;
  const holidays = findHolidayClosures(query);
  const next = holidays.filter((closure) => Date.parse(closure.endsAt) > now).slice(1, 4);
  const matchingNotes = searchActive ? notes.filter((note) => {
    const searchable = `${note.kind} ${note.title} ${note.author} ${note.notes} ${note.startDate} ${note.endDate}`.toLowerCase();
    return terms.every((term) => searchable.includes(term));
  }) : [];
  const results = [
    ...holidays.map((closure) => ({
      key: closure.id, date: closure.id, title: closure.name, detail: `${calendarDate(closure.id, true)} · Sundown ${calendarTime(closure.startsAt)}`,
      entryId: undefined,
    })),
    ...matchingNotes.map((note) => ({
      key: note.id, date: note.startDate, title: note.title, detail: `${note.kind === "vacation" ? "Vacation" : "Note"} · ${calendarSpan(note.startDate, note.endDate)}`,
      entryId: note.id,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <section aria-label="Find in calendar" className="mb-4 rounded-xl border border-white/10 bg-slate-900/65 p-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="relative shrink-0 xl:w-64">
          <Search size={16} className="pointer-events-none absolute left-3 top-3 text-sky-300" aria-hidden="true" />
          <input type="search" aria-label="Find in calendar" value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }}
            placeholder="Find a holiday or entry"
            className="h-10 w-full rounded-lg border border-white/10 bg-slate-950/70 pl-9 pr-9 text-sm text-white placeholder:text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 [&::-webkit-search-cancel-button]:hidden" />
          {query && (
            <button type="button" aria-label="Clear calendar search" onClick={() => setQuery("")}
              className="absolute right-1 top-1 grid size-8 place-items-center rounded text-slate-400 hover:bg-slate-800 hover:text-white">
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        {!searchActive && next.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-slate-400">Coming up</span>
            {next.map((closure) => (
              <button type="button" key={closure.id} onClick={() => onJump(closure.id)}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-sky-400/15 bg-sky-400/[0.07] px-2.5 py-1.5 text-xs font-medium text-sky-100 hover:border-sky-400/45 hover:bg-sky-400/15 focus-visible:outline focus-visible:outline-sky-400">
                <span className="truncate">{closure.name}</span>
                <span className="shrink-0 text-sky-200/70">{calendarDate(closure.id).split(", ")[1]}</span>
                <ArrowRight size={12} className="shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </div>
      {searchActive && (
        <div className="mt-3 border-t border-white/10 pt-2">
          <p role="status" className="px-2 py-1 text-xs text-slate-400">
            {results.length === 0 ? "No matching holidays or entries. Try a name or year." : `${results.length} ${results.length === 1 ? "result" : "results"}`}
          </p>
          {results.length > 0 && (
            <ul aria-label="Calendar search results" className="max-h-56 space-y-0.5 overflow-y-auto">
              {results.map((result) => (
                <li key={result.key}>
                  <button type="button" onClick={() => onJump(result.date, result.entryId)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-800/80 focus-visible:outline focus-visible:outline-sky-400">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{result.title}</span>
                      <span className="block text-xs text-slate-400">{result.detail}</span>
                    </span>
                    <ArrowRight size={16} className="shrink-0 text-sky-300" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
