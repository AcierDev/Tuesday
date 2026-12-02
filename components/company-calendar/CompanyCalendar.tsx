"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight,
  Download, MapPin, Moon, Sunset,
} from "lucide-react";
import {
  calendarDays, companyCalendar, getCalendarEntries, hendersonDay, nextHolidayClosure,
  type CalendarClosure, type CalendarEntry, type LimitedWorkDay,
} from "@/lib/company-calendar";
import { cn } from "@/utils/functions";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const months = ["January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December"];
const firstYear = Number(companyCalendar.start.slice(0, 4));
const lastYear = Number(companyCalendar.end.slice(0, 4));
const firstMonth = companyCalendar.start.slice(0, 7);
const lastMonth = companyCalendar.end.slice(0, 7);
const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
const limitedByDate = new Map(companyCalendar.limitedDays.map((day) => [day.date, day]));
const dateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
});
const fullDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric",
});
const localTimeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: companyCalendar.timeZone, hour: "numeric", minute: "2-digit",
});

const dateLabel = (day: string) => dateFormat.format(new Date(`${day.slice(0, 10)}T12:00:00Z`));
const timeLabel = (timestamp: string) => localTimeFormat.format(new Date(timestamp));
const timeRange = (timestamp: string) => `${dateLabel(timestamp)} · ${timeLabel(timestamp)}`;
const clampMonth = (month: string) => month < firstMonth ? firstMonth : month > lastMonth ? lastMonth : month;
const control = "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/10 bg-slate-900/80 px-3 text-sm font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-default disabled:opacity-40";

const entryStyle = {
  cutoff: { pill: "border-sky-400/20 bg-sky-400/10 text-sky-200", dot: "bg-sky-300" },
  closed: { pill: "border-indigo-400/20 bg-indigo-500/15 text-indigo-200", dot: "bg-indigo-300" },
  limited: { pill: "border-amber-400/20 bg-amber-400/10 text-amber-200", dot: "bg-amber-300" },
};

function hasEarlierLimit(date: string): boolean {
  const rule = limitedByDate.get(date)?.rule;
  return rule === "after-midday" || rule === "chol-hamoed";
}

function shortEntry(entry: CalendarEntry): string {
  if (entry.type === "cutoff") {
    const label = hasEarlierLimit(entry.date) ? "Closes" : "Cutoff";
    return `${label} ${timeLabel(entry.closure.startsAt)}`;
  }
  if (entry.type === "closed") return entry.day.holiday ?? "Shabbat";
  if (entry.limited.rule === "after-midday" && entry.at) return `Limited after ${timeLabel(entry.at)}`;
  if (entry.limited.rule === "before-midday" && entry.at) return `Limited until ${timeLabel(entry.at)}`;
  if (entry.limited.rule === "chol-hamoed") return entry.limited.name.split(" · ")[0] + " · Limited";
  return `${entry.limited.name} · Work custom`;
}

function limitedDescription(day: LimitedWorkDay): string {
  switch (day.rule) {
    case "after-midday":
      return "Limit ordinary work from halachic midday until the full holiday closure.";
    case "before-midday":
      return "Plan around the fast. Many avoid routine work until halachic midday.";
    case "custom":
      return "Customs vary. Many avoid routine work and leave time for the mitzvot of Purim.";
    case "chol-hamoed":
      return "Intermediate festival day. Avoid scheduling routine production or office work without checking what is permitted.";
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
          <dt className="text-slate-400">{hasEarlierLimit(closure.id) ? "Full closure starts" : "Work cutoff"}</dt>
          <dd className="font-semibold tabular-nums text-sky-200">{timeRange(closure.startsAt)}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
          <dt className="text-slate-400">Sunset</dt>
          <dd className="tabular-nums text-slate-200">{timeLabel(closure.sunsetAt)}</dd>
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
          {day.rule === "custom" ? "Work custom" : "Limited work"}
        </span>
        <span className="text-xs text-slate-400">{dateLabel(day.date)}</span>
      </div>
      <h3 className="font-semibold text-white">{day.name}</h3>
      {day.at && <p className="mt-1 text-sm font-semibold tabular-nums text-amber-200">
        {day.rule === "after-midday" ? "Limited after " : "Limited until "}{timeLabel(day.at)}
      </p>}
      <p className="mt-1 text-sm leading-relaxed text-slate-300">{limitedDescription(day)}</p>
    </article>
  );
}

export function CompanyCalendar({ initialNow }: { initialNow: number }) {
  const [now, setNow] = useState(initialNow);
  const today = hendersonDay(now);
  const [month, setMonth] = useState(() => clampMonth(today.slice(0, 7)));
  const [selection, setSelection] = useState<string | null>(null);
  const [showShabbat, setShowShabbat] = useState(false);
  const calendarRef = useRef<HTMLElement>(null);
  const agendaRef = useRef<HTMLElement>(null);
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5));
  const days = calendarDays(month);
  const entries = useMemo(() => getCalendarEntries(showShabbat), [showShabbat]);
  const next = nextHolidayClosure(now);
  const nextInProgress = next && Date.parse(next.startsAt) <= now;
  const nextEve = next && limitedByDate.get(next.id);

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
    if (selection && window.matchMedia("(max-width: 767px)").matches) {
      agendaRef.current?.scrollIntoView({ block: "start" });
    }
  }, [selection]);

  function changeMonth(value: string) {
    setMonth(clampMonth(value));
    setSelection(null);
  }

  function stepMonth(amount: number) {
    const nextMonth = new Date(Date.UTC(year, monthNumber - 1 + amount, 1)).toISOString().slice(0, 7);
    changeMonth(nextMonth);
  }

  function goToToday() {
    const current = Date.now();
    setNow(current);
    changeMonth(hendersonDay(current).slice(0, 7));
  }

  function showNextClosure(closure: CalendarClosure) {
    const day = nextInProgress ? today : closure.id;
    setMonth(clampMonth(day.slice(0, 7)));
    setSelection(day);
  }

  const visibleEntries = selection
    ? entries.get(selection) ?? []
    : days.flatMap((day) => day ? entries.get(day) ?? [] : []);
  const closureIds = new Set<string>();
  const agenda = visibleEntries.filter((entry) => {
    if (!entry.closure) return true;
    if (closureIds.has(entry.closure.id)) return false;
    closureIds.add(entry.closure.id);
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-950 px-3 pb-24 pt-4 text-slate-100 sm:px-6 sm:pt-6 lg:px-8">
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
            <a href="/calendar/closures.ics" className={control}>
              <Download size={15} aria-hidden="true" /> Export holiday closures
            </a>
          </div>
        </header>

        {next && (
          <section aria-label={nextInProgress ? "Current holiday closure" : "Next holiday closure"} className="mb-5 grid gap-4 rounded-2xl border border-sky-300/20 bg-gradient-to-br from-[#102744] via-[#121c36] to-[#151b32] p-4 shadow-lg shadow-black/20 sm:p-5 md:grid-cols-[minmax(210px,1fr)_auto] md:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-sky-200">
                {nextInProgress ? "Closed now" : "Next holiday closure"}
              </p>
              <button type="button" onClick={() => showNextClosure(next)} className="mt-1 inline-flex items-center gap-2 rounded text-left text-xl font-semibold tracking-tight text-white hover:text-sky-200 focus-visible:outline focus-visible:outline-sky-400">
                {next.name}<ArrowUpRight size={18} aria-hidden="true" className="shrink-0 text-sky-300" />
              </button>
              {nextEve?.rule === "after-midday" && nextEve.at && !nextInProgress && (
                <p className="mt-1 text-xs text-amber-200">Erev Pesach · Limited work after {timeLabel(nextEve.at)}</p>
              )}
            </div>
            <dl className="grid grid-cols-2 items-start gap-3 border-t border-white/10 pt-3 sm:gap-5 md:border-l md:border-t-0 md:pl-5 md:pt-0">
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-slate-300"><Sunset size={14} aria-hidden="true" className="text-sky-300" /> Full closure starts</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums text-white sm:text-base">{timeRange(next.startsAt)}</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-slate-300"><Moon size={14} aria-hidden="true" className="text-indigo-300" /> Ends at nightfall</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums text-white sm:text-base">{timeRange(next.endsAt)}</dd>
              </div>
            </dl>
          </section>
        )}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_350px]">
          <section ref={calendarRef} aria-label="Monthly calendar" className="glass-surface min-w-0 scroll-mt-3 overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 p-3 sm:p-4">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button type="button" aria-label="Previous month" disabled={month === firstMonth} onClick={() => stepMonth(-1)} className={cn(control, "w-9 px-0")}>
                  <ChevronLeft size={17} aria-hidden="true" />
                </button>
                <label className="sr-only" htmlFor="company-calendar-month">Month</label>
                <select id="company-calendar-month" value={monthNumber} className={cn(control, "max-sm:w-[105px] max-sm:px-2")}
                  onChange={(event) => changeMonth(`${year}-${String(event.target.value).padStart(2, "0")}`)}>
                  {months.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
                </select>
                <label className="sr-only" htmlFor="company-calendar-year">Year</label>
                <select id="company-calendar-year" value={year} className={cn(control, "max-sm:w-[74px] max-sm:px-2")}
                  onChange={(event) => changeMonth(`${event.target.value}-${month.slice(5)}`)}>
                  {years.map((value) => <option key={value}>{value}</option>)}
                </select>
                <button type="button" aria-label="Next month" disabled={month === lastMonth} onClick={() => stepMonth(1)} className={cn(control, "w-9 px-0")}>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </div>
              <button type="button" onClick={goToToday} className={control}>Today</button>
            </div>
            <div className="grid grid-cols-7 bg-slate-900/50">
              {weekdays.map((day) => (
                <div key={day} className="px-1 py-2 text-center text-xs font-semibold text-slate-400 sm:px-2">{day}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-px border-y border-white/10 bg-white/10" aria-label={`${months[monthNumber - 1]} ${year}`}>
              {days.map((date, index) => {
                const dayEntries = date ? entries.get(date) ?? [] : [];
                const isToday = date === today;
                const selected = date === selection;
                const closed = dayEntries.some((entry) => entry.type === "closed");
                const cellClass = cn("flex min-h-[48px] min-w-0 flex-col gap-1 p-1 text-left sm:min-h-[80px] sm:p-2",
                  !date ? "bg-slate-950/75" : closed ? "bg-[#171d38]" : index % 7 === 0 || index % 7 === 6 ? "bg-[#0d1323]" : "bg-[#101727]",
                  date && dayEntries.length > 0 && "transition-colors hover:bg-slate-800 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400",
                  date && selected && "z-10 ring-1 ring-inset ring-sky-400");
                if (!date) return <div key={`empty-${index}`} aria-hidden="true" className={cellClass} />;
                const number = <span className={cn("grid size-6 place-items-center rounded-md text-xs font-semibold tabular-nums",
                  isToday ? "bg-sky-300 text-slate-950" : "text-slate-200")} aria-current={isToday ? "date" : undefined}>
                  {Number(date.slice(8))}
                </span>;
                if (dayEntries.length === 0) return <div key={date} className={cellClass}>{number}</div>;
                return (
                  <button type="button" key={date} className={cellClass} aria-pressed={selected}
                    aria-label={`${fullDateFormat.format(new Date(`${date}T12:00:00Z`))}. ${dayEntries.map((entry) =>
                      entry.type === "cutoff" ? `${entry.closure.name}, ${shortEntry(entry)}` :
                        entry.type === "closed" ? `Closed, ${shortEntry(entry)}` : shortEntry(entry)).join(". ")}`}
                    onClick={() => setSelection(selected ? null : date)}>
                    {number}
                    <span aria-hidden="true" className="flex gap-1 pl-1 sm:hidden">
                      {dayEntries.map((entry) => <span key={entry.type} className={cn("size-1.5 rounded-full", entryStyle[entry.type].dot)} />)}
                    </span>
                    <span aria-hidden="true" className="hidden w-full space-y-1 sm:block">
                      {dayEntries.map((entry) => <span key={entry.type} className={cn("block truncate rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-tight lg:text-[11px]", entryStyle[entry.type].pill)}>
                        {shortEntry(entry)}
                      </span>)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-300">
                {([["cutoff", "Work cutoff"], ["closed", "Closed"], ["limited", "Limited work"]] as const).map(([type, label]) => (
                  <span key={type} className="inline-flex items-center gap-1.5"><span className={cn("size-2 rounded-full", entryStyle[type].dot)} />{label}</span>
                ))}
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-300">
                <input type="checkbox" checked={showShabbat} onChange={(event) => {
                  setShowShabbat(event.target.checked);
                  setSelection(null);
                }} className="size-4 accent-sky-400" />
                Show weekly Shabbat
              </label>
            </div>
          </section>

          <section ref={agendaRef} aria-label="Calendar agenda" className="glass-surface scroll-mt-3 rounded-2xl p-3 sm:p-4">
            <div className="mb-3 flex items-center justify-between gap-2 px-1">
              <h2 className="font-semibold text-white">{selection ? dateLabel(selection) : `${months[monthNumber - 1]} schedule`}</h2>
              {selection && <button type="button" onClick={() => {
                setSelection(null);
                if (window.matchMedia("(max-width: 767px)").matches) {
                  calendarRef.current?.scrollIntoView({ block: "start" });
                }
              }} className="rounded text-xs font-semibold text-sky-300 hover:text-sky-100 focus-visible:outline focus-visible:outline-sky-400">Show month</button>}
            </div>
            <div className="space-y-2.5">
              {agenda.map((entry) => entry.closure
                ? <ClosureCard key={`closure-${entry.closure.id}`} closure={entry.closure} />
                : <LimitedCard key={`limited-${entry.date}`} day={entry.limited} />)}
              {agenda.length === 0 && (
                <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-sm text-slate-400">
                  {selection ? "No events on this date." : "No holiday closures or limited-work days this month."}
                </p>
              )}
            </div>
          </section>
        </div>
        <footer className="mt-4 max-w-4xl space-y-1 text-xs leading-relaxed text-slate-400">
          <p>Orthodox diaspora schedule through December {lastYear}. Full closures start at candle lighting, about 18 minutes before sunset, and end at 8.5° nightfall. Some practices vary by community.</p>
          <p>Dates and times from <a className="text-sky-300 underline decoration-sky-500/50 underline-offset-2" href="https://www.hebcal.com/home/195/jewish-calendar-rest-api" target="_blank" rel="noreferrer">Hebcal</a> (<a className="text-sky-300 underline decoration-sky-500/50 underline-offset-2" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>).</p>
        </footer>
      </div>
    </div>
  );
}
