"use client";

import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight,
  Download, History, MapPin, Moon, Plus, Sunset,
} from "lucide-react";
import {
  calendarDays, companyCalendar, getCalendarClosureSpans, getCalendarEntries,
  hendersonClockPercent, hendersonDay, nextHolidayClosure,
  type CalendarClosure, type CalendarClosureSpan, type CalendarEntry, type LimitedWorkDay,
} from "@/lib/company-calendar";
import type { CalendarNote } from "@/lib/company-calendar-entries";
import { cn } from "@/utils/functions";
import { CalendarFinder } from "./CalendarFinder";
import { CalendarYearOverview } from "./CalendarYearOverview";
import {
  CalendarEntryEditor, CalendarEntryHistory, CalendarNoteCard, useCalendarNotes,
  type CalendarEditorState,
} from "./CalendarNotes";
import { calendarControl as control, calendarDate as dateLabel, calendarInstant as timeRange, calendarMonthNames as months, calendarPrimary, calendarTime as timeLabel } from "./calendar-format";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const views = ["Month", "Year"] as const;
const firstYear = Number(companyCalendar.start.slice(0, 4));
const lastYear = Number(companyCalendar.end.slice(0, 4));
const firstMonth = companyCalendar.start.slice(0, 7);
const lastMonth = companyCalendar.end.slice(0, 7);
const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
const fullDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric",
});
const clampMonth = (month: string) => month < firstMonth ? firstMonth : month > lastMonth ? lastMonth : month;
const stackedCalendar = "(max-width: 1279px)";
const narrowCalendar = "(max-width: 639px)";
const closureSpans = getCalendarClosureSpans();
const allEntries = getCalendarEntries(true);
const entriesWithoutWeeklyShabbat = getCalendarEntries(false);

const entryStyle = {
  cutoff: { pill: "border-red-300/20 bg-slate-950/60 text-red-100" },
  closed: { pill: "border-red-300/20 bg-slate-950/60 text-red-100" },
  limited: { pill: "border-amber-400/20 bg-amber-400/10 text-amber-200", dot: "bg-amber-300" },
  note: { pill: "border-teal-400/20 bg-teal-400/10 text-teal-200", dot: "bg-teal-300" },
};

function shortEntry(entry: CalendarEntry): string {
  if (entry.type === "cutoff") return `Sundown ${timeLabel(entry.closure.startsAt)}`;
  if (entry.type === "closed") return entry.day.holiday ?? "Shabbat";
  if (entry.limited.rule === "chol-hamoed") return "Chol HaMoed";
  return entry.limited.name;
}

function limitedDescription(day: LimitedWorkDay): string {
  switch (day.rule) {
    case "fast":
      return "Jewish fast day. Plan around availability.";
    case "custom":
      return "Customs vary. Many avoid routine work and leave time for the mitzvot of Purim.";
    case "chol-hamoed":
      return "Intermediate festival day. Melacha is permitted within the laws of Chol HaMoed.";
  }
}

function ClosureCard({ closure }: { closure: CalendarClosure }) {
  const includesShabbat = closure.kind === "holiday" && closure.days.some((day) => day.shabbat);
  return (
    <article className="rounded-xl border border-indigo-300/15 bg-indigo-500/[0.06] p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-indigo-400/20 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-200">
          Closed
        </span>
        {includesShabbat && <span className="text-xs text-slate-300">Includes Shabbat</span>}
      </div>
      <h3 className="font-semibold leading-snug text-white">{closure.name}</h3>
      <dl className="mt-3 space-y-2.5 text-sm">
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
          <dt className="text-slate-400">Work stops at sundown</dt>
          <dd className="font-semibold tabular-nums text-sky-200">{timeRange(closure.startsAt)}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
          <dt className="text-slate-400">Nightfall · closure ends</dt>
          <dd className="font-semibold tabular-nums text-indigo-200">{timeRange(closure.endsAt)}</dd>
        </div>
      </dl>
      {closure.kind === "holiday" && (
        <ul className="mt-3 space-y-1 border-t border-white/10 pt-3 text-xs text-slate-400">
          {closure.days.map((day) => (
            <li key={day.date} className="flex flex-wrap justify-between gap-x-2">
              <span>{dateLabel(day.date)} · {day.holiday ?? "Shabbat"}</span>
              {day.hebrewDate && <span>{day.hebrewDate}</span>}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function LimitedCard({ day }: { day: LimitedWorkDay }) {
  return (
    <article className="rounded-xl border border-amber-400/15 bg-amber-400/[0.045] p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
          {day.rule === "chol-hamoed" ? "Observance" : day.rule === "fast" ? "Fast day" : "Work custom"}
        </span>
        <span className="text-xs text-slate-400">{dateLabel(day.date)}</span>
      </div>
      <h3 className="font-semibold text-white">{day.name}</h3>
      <p className="mt-1 text-sm leading-relaxed text-slate-300">{limitedDescription(day)}</p>
    </article>
  );
}

function closureDescription({ closure, startsToday, endsToday }: CalendarClosureSpan): string {
  if (startsToday && endsToday) {
    return `${closure.name}. Work prohibited from sundown at ${timeLabel(closure.startsAt)} until nightfall at ${timeLabel(closure.endsAt)}`;
  }
  if (startsToday) return `${closure.name}. Work prohibited from sundown at ${timeLabel(closure.startsAt)}`;
  if (endsToday) return `${closure.name}. Work prohibited until nightfall at ${timeLabel(closure.endsAt)}`;
  return `${closure.name}. Work prohibited all day`;
}

function CurrentTimeLine({ initialNow, date }: { initialNow: number; date: string }) {
  const [now, setNow] = useState(initialNow);

  useEffect(() => {
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      if (document.visibilityState !== "hidden") {
        timer = window.setTimeout(tick, 1_000 - current % 1_000);
      }
    }
    tick();
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  if (hendersonDay(now) !== date) return null;
  return (
    <span aria-hidden="true" data-calendar-now="true"
      className="pointer-events-none absolute inset-y-0 z-[1] w-0.5 bg-cyan-300"
      style={{ left: `${hendersonClockPercent(now)}%` }} />
  );
}

export function CompanyCalendar({ initialNow }: { initialNow: number }) {
  const [now, setNow] = useState(initialNow);
  const [view, setView] = useState<(typeof views)[number]>("Month");
  const today = hendersonDay(now);
  const [monthOverride, setMonthOverride] = useState<string | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const month = monthOverride ?? clampMonth((selection ?? today).slice(0, 7));
  const [showShabbat, setShowShabbat] = useState(false);
  const [focusedDay, setFocusedDay] = useState<string | null>(null);
  const [highlightedNote, setHighlightedNote] = useState<string>();
  const [editor, setEditor] = useState<CalendarEditorState | null>(null);
  const [history, setHistory] = useState<{ id: string | null } | null>(null);
  const [author, setAuthor] = useState("");
  const [notice, setNotice] = useState("");
  const { notes, status: notesStatus, refresh, saveNote } = useCalendarNotes();
  const calendarRef = useRef<HTMLElement>(null);
  const agendaRef = useRef<HTMLElement>(null);
  const focusDrilldown = useRef(false);
  const yearOverview = view === "Year";
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5));
  const days = calendarDays(month);
  const entries = showShabbat ? allEntries : entriesWithoutWeeklyShabbat;
  const activeNotes = notes.filter((note) => note.status === "active");
  const monthStart = `${month}-01`;
  const monthEnd = days.findLast((day) => day !== null) ?? monthStart;
  const agendaNotes = activeNotes.filter((note) => note.startDate <= (selection ?? monthEnd) &&
    note.endDate >= (selection ?? monthStart));
  const tabDay = focusedDay?.startsWith(month) ? focusedDay : today.startsWith(month) ? today : monthStart;
  const next = nextHolidayClosure(now);
  const nextInProgress = next && Date.parse(next.startsAt) <= now;

  useEffect(() => {
    let timer: number;
    function refreshClock() {
      window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      // Closure transitions are minute-aligned in the published schedule.
      timer = window.setTimeout(refreshClock, 60_000 - current % 60_000);
    }
    refreshClock();
    window.addEventListener("focus", refreshClock);
    document.addEventListener("visibilitychange", refreshClock);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refreshClock);
      document.removeEventListener("visibilitychange", refreshClock);
    };
  }, []);

  useEffect(() => {
    const calendar = calendarRef.current;
    if (yearOverview) {
      if (window.matchMedia(narrowCalendar).matches) calendar?.scrollIntoView({ block: "start" });
      return;
    }
    if (!focusDrilldown.current) return;
    focusDrilldown.current = false;
    calendar?.querySelector<HTMLButtonElement>('[data-calendar-day][tabindex="0"]')?.focus({ preventScroll: true });
    calendar?.scrollIntoView({ block: "start" });
  }, [yearOverview]);

  useEffect(() => {
    if (!yearOverview && selection && window.matchMedia(stackedCalendar).matches) {
      agendaRef.current?.scrollIntoView({ block: "start" });
    }
  }, [selection, yearOverview]);

  function changeMonth(value: string) {
    setMonthOverride(clampMonth(value));
    setSelection(null);
    setHighlightedNote(undefined);
  }

  function stepPeriod(amount: number) {
    const nextMonth = new Date(Date.UTC(year, monthNumber - 1 + amount * (yearOverview ? 12 : 1), 1)).toISOString().slice(0, 7);
    changeMonth(nextMonth);
  }

  function goToToday() {
    setView("Month");
    setNow(Date.now());
    setMonthOverride(null);
    setSelection(null);
    setFocusedDay(null);
    setHighlightedNote(undefined);
  }

  function jumpToDate(day: string, entryId?: string) {
    if (yearOverview) focusDrilldown.current = true;
    setView("Month");
    setMonthOverride(clampMonth(day.slice(0, 7)));
    setSelection(day);
    setFocusedDay(day);
    setHighlightedNote(entryId);
  }

  function openMonthFromYear(value: string) {
    focusDrilldown.current = true;
    setFocusedDay(null);
    changeMonth(value);
    setView("Month");
  }

  function moveDayFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offsets: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
      Home: -(index % 7), End: 6 - index % 7,
    };
    const offset = offsets[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const date = days[index + offset];
    if (date) calendarRef.current?.querySelector<HTMLButtonElement>(`[data-calendar-day="${date}"]`)?.focus();
  }

  function addEntry() {
    const date = selection ?? (today.startsWith(month) ? today : monthStart);
    setEditor({ mode: "create", date });
  }

  function onNoteSaved(note: CalendarNote) {
    saveNote(note);
    setAuthor(note.author);
    setEditor(null);
    setNotice(note.status === "canceled" ? "Entry canceled. Its history is preserved." : "Calendar entry saved.");
    if (note.status === "active") jumpToDate(note.startDate, note.id);
  }

  const visibleEntries = selection
    ? allEntries.get(selection) ?? []
    : days.flatMap((day) => day ? entries.get(day) ?? [] : []);
  const closureIds = new Set<string>();
  const agenda = visibleEntries.filter((entry) => {
    if (!entry.closure) return true;
    if (closureIds.has(entry.closure.id)) return false;
    closureIds.add(entry.closure.id);
    return true;
  });

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,#101e36_0%,#020617_58%)] px-3 pb-24 pt-4 text-slate-100 sm:px-6 sm:pt-6 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        <header className="mb-5">
          <Link href="/orders" className="mb-4 inline-flex items-center gap-1.5 rounded text-sm text-slate-400 hover:text-sky-200 focus-visible:outline focus-visible:outline-sky-400">
            <ArrowLeft size={15} aria-hidden="true" /> Orders
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="hidden size-11 shrink-0 place-items-center rounded-xl border border-sky-300/20 bg-sky-400/10 text-sky-200 sm:grid">
                <CalendarDays size={21} aria-hidden="true" />
              </div>
              <div>
                <h1 className="heading-page tracking-tight">Company Calendar</h1>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-400">
                  <MapPin size={14} aria-hidden="true" /> Henderson, NV · Pacific time
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={calendarPrimary} onClick={addEntry}><Plus size={16} aria-hidden="true" /> Add entry</button>
              <button type="button" className={control} onClick={() => { void refresh(); setHistory({ id: null }); }}>
                <History size={15} aria-hidden="true" /> History
              </button>
              <a href="/calendar/closures.ics" className={control} aria-label="Export holiday closures">
                <Download size={15} aria-hidden="true" /> Export
              </a>
            </div>
          </div>
        </header>

        {next && (
          <section aria-label={nextInProgress ? "Current holiday closure" : "Next holiday closure"} className="mb-5 grid gap-4 rounded-2xl border border-sky-300/20 bg-gradient-to-br from-[#102744] via-[#121c36] to-[#151b32] p-4 shadow-lg shadow-black/20 sm:p-5 md:grid-cols-[minmax(210px,1fr)_auto] md:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-sky-200">
                {nextInProgress ? "Closed now" : "Next holiday closure"}
              </p>
              <button type="button" onClick={() => jumpToDate(nextInProgress ? today : next.id)} className="mt-1 inline-flex items-center gap-2 rounded text-left text-2xl font-semibold tracking-tight text-white hover:text-sky-200 focus-visible:outline focus-visible:outline-sky-400">
                {next.name}<ArrowUpRight size={18} aria-hidden="true" className="shrink-0 text-sky-300" />
              </button>
            </div>
            <dl className="grid grid-cols-2 items-start gap-3 border-t border-white/10 pt-3 sm:gap-5 md:border-l md:border-t-0 md:pl-5 md:pt-0">
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-slate-300"><Sunset size={14} aria-hidden="true" className="text-sky-300" /> Work stops at sundown</dt>
                <dd className="mt-1 text-sm font-bold tabular-nums text-sky-100 sm:text-base">{timeRange(next.startsAt)}</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-slate-300"><Moon size={14} aria-hidden="true" className="text-indigo-300" /> Ends at nightfall</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums text-white sm:text-base">{timeRange(next.endsAt)}</dd>
              </div>
            </dl>
          </section>
        )}
        <CalendarFinder now={now} notes={activeNotes} onJump={jumpToDate} />
        {notice && <p className="mb-3 text-sm text-teal-200" role="status">{notice}</p>}

        <div className={cn("grid items-start gap-4", !yearOverview && "xl:grid-cols-[minmax(0,1fr)_350px]")}>
          <section ref={calendarRef} aria-label={yearOverview ? "Year overview" : "Monthly calendar"} className="glass-surface min-w-0 scroll-mt-3 overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 p-3 sm:p-4">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button type="button" aria-label={yearOverview ? "Previous year" : "Previous month"} disabled={yearOverview ? year === firstYear : month === firstMonth} onClick={() => stepPeriod(-1)} className={cn(control, "w-9 px-0")}>
                  <ChevronLeft size={17} aria-hidden="true" />
                </button>
                {!yearOverview && <>
                  <label className="sr-only" htmlFor="company-calendar-month">Month</label>
                  <select id="company-calendar-month" value={monthNumber} className={cn(control, "max-sm:w-[105px] max-sm:px-2")}
                    onChange={(event) => changeMonth(`${year}-${String(event.target.value).padStart(2, "0")}`)}>
                    {months.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
                  </select>
                </>}
                <label className="sr-only" htmlFor="company-calendar-year">Year</label>
                <select id="company-calendar-year" value={year} className={cn(control, "max-sm:w-[74px] max-sm:px-2")}
                  onChange={(event) => changeMonth(`${event.target.value}-${month.slice(5)}`)}>
                  {years.map((value) => <option key={value}>{value}</option>)}
                </select>
                <button type="button" aria-label={yearOverview ? "Next year" : "Next month"} disabled={yearOverview ? year === lastYear : month === lastMonth} onClick={() => stepPeriod(1)} className={cn(control, "w-9 px-0")}>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div role="group" aria-label="Calendar view" className="inline-flex rounded-lg border border-white/10 bg-slate-900/80 p-0.5">
                  {views.map((mode) => <button type="button" key={mode} aria-pressed={mode === view}
                    aria-label={mode === "Year" ? "Year overview" : "Month view"} onClick={() => setView(mode)}
                    className={cn("h-[30px] rounded-md px-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 focus-visible:outline focus-visible:outline-sky-400",
                      mode === view && "bg-sky-300/15 text-sky-100 hover:bg-sky-300/20")}>{mode}</button>)}
                </div>
                <button type="button" onClick={goToToday} className={control}>Today</button>
              </div>
            </div>
            {yearOverview ? <>
              {notesStatus === "error" && (
                <p className="mx-4 mt-3 rounded-lg border border-rose-300/20 p-2 text-sm text-rose-200" role="alert">
                  Team entries could not load. <button type="button" className="underline" onClick={() => void refresh()}>Try again</button>
                </p>
              )}
              <CalendarYearOverview year={year} today={today} selection={selection} notes={activeNotes}
                closureSpans={closureSpans} onOpenMonth={openMonthFromYear} onOpenDay={jumpToDate} />
            </> : <>
            <div className="grid grid-cols-7 bg-slate-900/50">
              {weekdays.map((day) => (
                <div key={day} className="px-1 py-2 text-center text-xs font-semibold text-slate-400 sm:px-2">{day}</div>
              ))}
            </div>
            <p className="sr-only" id="company-calendar-keys">Use arrow keys to move between dates. Press Enter to show a date.</p>
            <div className="grid grid-cols-7 gap-px border-y border-white/10 bg-white/10" role="group" aria-label={`${months[monthNumber - 1]} ${year}`} aria-describedby="company-calendar-keys">
              {days.map((date, index) => {
                const dayEntries = date ? entries.get(date) ?? [] : [];
                const dayNotes = date ? activeNotes.filter((note) => note.startDate <= date && note.endDate >= date) : [];
                const spans = date ? closureSpans.get(date) ?? [] : [];
                const isToday = date === today;
                const selected = date === selection;
                const cellClass = cn("relative isolate flex min-h-[46px] min-w-0 flex-col gap-1 overflow-hidden p-1 text-left sm:min-h-[74px] sm:p-2",
                  !date ? "bg-slate-950/75" : index % 7 === 0 || index % 7 === 6 ? "bg-[#0d1323]" : "bg-[#101727]",
                  date && "transition-colors hover:bg-slate-800 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400",
                  date && selected && "z-10 bg-sky-900/50 ring-1 ring-inset ring-sky-400");
                if (!date) return <div key={`empty-${index}`} aria-hidden="true" className={cellClass} />;
                const number = <span className={cn("grid size-6 place-items-center rounded-md text-xs font-semibold tabular-nums",
                  isToday ? "bg-sky-300 text-slate-950" : "text-slate-200")}>
                  {Number(date.slice(8))}
                </span>;
                const description = [
                  ...(isToday ? [`Current Henderson time ${timeLabel(new Date(now).toISOString())}`] : []),
                  ...spans.map(closureDescription),
                  ...dayEntries.filter((entry) => entry.type === "limited").map(shortEntry),
                  ...dayNotes.map((note) => note.title),
                ];
                return (
                  <button type="button" key={date} className={cellClass} aria-pressed={selected} data-calendar-day={date}
                    tabIndex={date === tabDay ? 0 : -1} aria-current={isToday ? "date" : undefined}
                    aria-label={[fullDateFormat.format(new Date(`${date}T12:00:00Z`)), ...description].join(". ")}
                    onFocus={() => setFocusedDay(date)} onKeyDown={(event) => moveDayFocus(event, index)}
                    onClick={() => {
                      setHighlightedNote(undefined);
                      setSelection(selected ? null : date);
                    }}>
                    {spans.map(({ closure, start, end, startsToday, endsToday }) => (
                      <Fragment key={closure.id}>
                        <span aria-hidden="true" data-calendar-closure="true"
                          className="pointer-events-none absolute inset-y-0 -z-10 bg-red-500/20"
                          style={{ left: `${start}%`, width: `${end - start}%` }} />
                        {startsToday && <span aria-hidden="true" data-closure-boundary="start"
                          className="pointer-events-none absolute inset-y-0 -z-10 w-0.5 bg-red-400"
                          style={{ left: `${start}%` }} />}
                        {endsToday && <span aria-hidden="true" data-closure-boundary="end"
                          className="pointer-events-none absolute inset-y-0 -z-10 w-0.5 bg-red-400"
                          style={{ left: `${end}%` }} />}
                      </Fragment>
                    ))}
                    {isToday && <CurrentTimeLine initialNow={now} date={date} />}
                    {number}
                    <span aria-hidden="true" className="flex gap-1 pl-1 sm:hidden">
                      {dayEntries.some((entry) => entry.type === "limited") && <span className={cn("size-1.5 rounded-full", entryStyle.limited.dot)} />}
                      {dayNotes.length > 0 && <span className={cn("size-1.5 rounded-full", entryStyle.note.dot)} />}
                    </span>
                    <span aria-hidden="true" className="hidden w-full space-y-1 sm:block">
                      {dayEntries.map((entry) => <span key={entry.type} className={cn("block truncate rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-tight lg:text-[11px]", entryStyle[entry.type].pill)}>
                        {shortEntry(entry)}
                      </span>)}
                      {dayNotes.length > 0 && (
                        <span className={cn("block truncate rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-tight lg:text-[11px]", entryStyle.note.pill)}>
                          {dayNotes.length === 1 ? dayNotes[0]?.title : `${dayNotes.length} team entries`}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm border-l-2 border-red-400 bg-red-500/20" />Work prohibited</span>
                <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-0.5 bg-cyan-300" />Current time</span>
                {([["limited", "Observance"], ["note", "Team entry"]] as const).map(([type, label]) => (
                  <span key={type} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={cn("size-2 rounded-full", entryStyle[type].dot)} />{label}</span>
                ))}
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-300">
                <input type="checkbox" checked={showShabbat} onChange={(event) => setShowShabbat(event.target.checked)}
                  className="size-4 accent-sky-400" />
                Show weekly Shabbat labels
              </label>
            </div>
            </>}
          </section>

          {!yearOverview && <section ref={agendaRef} aria-label="Calendar agenda" className="glass-surface scroll-mt-3 rounded-2xl p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <h2 className="font-semibold text-white">{selection ? dateLabel(selection) : `${months[monthNumber - 1]} schedule`}</h2>
              <div className="flex items-center gap-2">
                {selection && <button type="button" onClick={addEntry} className="flex items-center gap-1 rounded px-1 py-1 text-xs font-semibold text-teal-200 hover:bg-teal-400/10 focus-visible:outline focus-visible:outline-sky-400"><Plus size={13} aria-hidden="true" /> Add here</button>}
              {selection && <button type="button" onClick={() => {
                setSelection(null);
                setHighlightedNote(undefined);
                if (window.matchMedia(stackedCalendar).matches) {
                  calendarRef.current?.scrollIntoView({ block: "start" });
                }
              }} className="rounded text-xs font-semibold text-sky-300 hover:text-sky-100 focus-visible:outline focus-visible:outline-sky-400">Show month</button>}
              </div>
            </div>
            <div className="space-y-2.5">
              {notesStatus === "error" && (
                <p className="rounded-lg border border-rose-300/20 p-3 text-sm text-rose-200" role="alert">
                  Team entries could not load. <button type="button" className="underline" onClick={() => void refresh()}>Try again</button>
                </p>
              )}
              {agendaNotes.map((note) => <CalendarNoteCard key={note.id} note={note} highlighted={highlightedNote === note.id}
                onEdit={setEditor} onHistory={(id) => setHistory({ id })} />)}
              {agenda.map((entry) => entry.closure
                ? <ClosureCard key={`closure-${entry.closure.id}`} closure={entry.closure} />
                : <LimitedCard key={`limited-${entry.date}`} day={entry.limited} />)}
              {agenda.length === 0 && agendaNotes.length === 0 && notesStatus === "ready" && (
                <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-sm text-slate-400">
                  {selection ? "No events on this date." : "No closures or team entries this month."}
                </p>
              )}
            </div>
          </section>}
        </div>
        <footer className="mt-4 max-w-4xl space-y-1 text-xs leading-relaxed text-slate-400">
          <p>Jewish holidays follow the Orthodox diaspora calendar through December {lastYear}. Everwood’s schedule uses local sundown and ends closures at nightfall.</p>
          <p>Dates and times from <a className="text-sky-300 underline decoration-sky-500/50 underline-offset-2" href="https://www.hebcal.com/home/195/jewish-calendar-rest-api" target="_blank" rel="noreferrer">Hebcal</a> (<a className="text-sky-300 underline decoration-sky-500/50 underline-offset-2" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>).</p>
        </footer>
      </div>
      {editor && <CalendarEntryEditor edit={editor} author={author} onSaved={onNoteSaved} onClose={() => setEditor(null)} onConflict={() => void refresh()} />}
      {history && <CalendarEntryHistory notes={notes} listStatus={notesStatus} onRetryList={() => void refresh()}
        initialId={history.id} onClose={() => setHistory(null)}
        onRestore={(note) => { setHistory(null); setEditor({ mode: "restore", note }); }} />}
    </div>
  );
}
