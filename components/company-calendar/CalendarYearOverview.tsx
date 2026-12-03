import React from "react";
import { ArrowUpRight } from "lucide-react";
import { calendarDays, companyCalendar, type CalendarClosureSpan } from "@/lib/company-calendar";
import type { CalendarNote } from "@/lib/company-calendar-entries";
import { cn } from "@/utils/functions";
import { calendarDate, calendarMonthNames } from "./calendar-format";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const observances = new Map(companyCalendar.limitedDays.map((day) => [day.date, day.name]));
const markers = {
  shabbat: "h-2.5 w-2.5 rounded-sm border-l-2 border-red-400/80 bg-red-500/15",
  holiday: "h-2.5 w-2.5 rounded-sm border-l-2 border-t border-red-400 bg-red-500/30",
  vacation: "size-1.5 rounded-full bg-teal-300",
  note: "size-1.5 rounded-[1px] bg-amber-300",
  observance: "h-0.5 w-2 rounded-full bg-violet-300",
  today: "size-2.5 rounded-full ring-1 ring-cyan-300",
  selected: "size-2.5 rounded-sm ring-1 ring-sky-200",
};

type CalendarYearOverviewProps = {
  year: number;
  today: string;
  selection: string | null;
  notes: CalendarNote[];
  closureSpans: ReadonlyMap<string, CalendarClosureSpan[]>;
  onOpenMonth: (month: string) => void;
  onOpenDay: (date: string) => void;
};

export function CalendarYearOverview({ year, today, selection, notes, closureSpans, onOpenMonth, onOpenDay }: CalendarYearOverviewProps) {
  const yearNotes = notes.filter((note) => note.status === "active" && note.startDate <= `${year}-12-31` && note.endDate >= `${year}-01-01`);

  return (
    <div role="group" aria-label={`${year} calendar`} className="p-2.5 sm:p-4">
      <ul aria-label="Calendar symbols" className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-[11px] text-slate-300 sm:text-xs">
        {([["shabbat", "Shabbat closure"], ["holiday", "Yom Tov closure"], ["vacation", "Vacation"], ["note", "Company note"], ["observance", "Observance"], ["today", "Today"], ["selected", "Selected"]] as const).map(([marker, label]) => (
          <li key={marker} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={markers[marker]} />{label}</li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4">
        {calendarMonthNames.map((name, index) => {
          const month = `${year}-${String(index + 1).padStart(2, "0")}`;
          const days = calendarDays(month);
          const lastDate = days.findLast((date) => date !== null) ?? `${month}-01`;
          const monthNotes = yearNotes.filter((note) => note.startDate <= lastDate && note.endDate >= `${month}-01`);
          const closures = days.filter((date) => date && closureSpans.has(date)).length;
          const observanceCount = days.filter((date) => date && observances.has(date)).length;
          const vacations = monthNotes.filter((note) => note.kind === "vacation").length;
          const companyNotes = monthNotes.length - vacations;
          const summary = [`Open ${name} ${year}`, `${closures} ${closures === 1 ? "date" : "dates"} with work prohibited`,
            `${vacations} ${vacations === 1 ? "vacation" : "vacations"}`, `${companyNotes} company ${companyNotes === 1 ? "note" : "notes"}`,
            `${observanceCount} ${observanceCount === 1 ? "observance" : "observances"}`].join(". ");

          return (
            <article key={month} data-year-month={month} className="group/month relative isolate min-w-0 rounded-xl border border-white/10 bg-slate-950/45 px-1.5 pb-2 pt-1 transition-colors hover:border-sky-300/30 sm:px-3 sm:pb-3">
              <button type="button" onClick={() => onOpenMonth(month)} aria-label={summary}
                className="flex h-9 w-full items-center justify-between gap-1 rounded-lg px-1.5 text-left text-xs font-semibold text-slate-100 after:absolute after:inset-0 after:z-[1] after:rounded-xl group-hover/month:text-sky-200 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-sky-400 sm:text-sm">
                {name}<ArrowUpRight size={13} aria-hidden="true" className="shrink-0 text-slate-400 group-hover/month:text-sky-300" />
              </button>
              <div aria-hidden="true" className="mb-1 grid grid-cols-7 text-center text-[9px] font-medium leading-4 text-slate-400 sm:text-[10px]">
                {weekdays.map((day) => <span key={day}>{day[0]}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-px">
                {days.map((date, dayIndex) => {
                  if (!date) return <span aria-hidden="true" key={`empty-${dayIndex}`} className="h-5 sm:h-6" />;
                  const dateClosures = closureSpans.get(date) ?? [];
                  const closureNames = [...new Set(dateClosures.map(({ closure }) => closure.name))];
                  const closed = dateClosures.length > 0;
                  const holiday = dateClosures.some(({ closure }) => closure.kind === "holiday");
                  const observance = observances.get(date);
                  const vacations = monthNotes.some((note) => note.kind === "vacation" && note.startDate <= date && note.endDate >= date);
                  const companyNotes = monthNotes.some((note) => note.kind === "note" && note.startDate <= date && note.endDate >= date);
                  const isToday = date === today;
                  const selected = date === selection;
                  const label = [calendarDate(date, true), ...closureNames, closed && "Work prohibited", observance, vacations && "Vacation", companyNotes && "Company note", selected && "Selected"].filter(Boolean).join(". ");

                  return (
                    <button type="button" key={date} tabIndex={-1} onClick={() => onOpenDay(date)}
                      data-year-day={date} data-year-closure={closed || undefined} data-year-holiday={holiday || undefined}
                      data-year-vacation={vacations || undefined}
                      data-year-note={companyNotes || undefined} data-year-observance={Boolean(observance) || undefined}
                      data-year-selected={selected || undefined} aria-current={isToday ? "date" : undefined}
                      aria-label={label} title={label} className={cn("pointer-events-none relative grid h-5 min-w-0 justify-items-center rounded-sm border-l-2 border-transparent pr-0.5 pt-px text-[10px] leading-none tabular-nums text-slate-300 sm:h-6 sm:pt-0.5 lg:pointer-events-auto lg:z-[2] lg:hover:bg-slate-700/75 lg:hover:text-white",
                        closed && "border-red-400/80 bg-red-500/15 text-red-100",
                        holiday && "border-t border-red-400 bg-red-500/30 pt-0 sm:pt-px",
                        selected && "ring-1 ring-inset ring-sky-200")}>
                      <span className={cn("grid size-3.5 place-items-center rounded-full", isToday && "ring-1 ring-cyan-300 text-cyan-100")}>{Number(date.slice(8))}</span>
                      {(vacations || companyNotes || observance) && (
                        <span aria-hidden="true" className="absolute inset-x-0 bottom-px flex items-center justify-center gap-px sm:bottom-0.5">
                          {vacations && <span className={cn(markers.vacation, "size-1")} />}
                          {companyNotes && <span className={cn(markers.note, "size-1")} />}
                          {observance && <span className={cn(markers.observance, "h-px w-[5px]")} />}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
