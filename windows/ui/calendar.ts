// The company calendar: published closures and the team's own entries. The same rules as the Mac app (Calendar.swift).
import { board } from "./board.ts";
import { SITE } from "./config.ts";
import { days, format } from "./days.ts";
import { Model } from "./model.ts";
import { send } from "./native.ts";
import { atSignOut, nav } from "./nav.ts";
import { store } from "./store.ts";

export type Closure = { id: string; kind: string; name: string; festivalShabbat?: boolean | null; startsAt: string; endsAt: string; days: { date: string; holiday?: string | null; hebrewDate?: string | null; shabbat: boolean }[] };
export type LimitedDay = { date: string; name: string; hebrewDate: string; rule: string };
/** A vacation or company note. Every saved version stays in its history. */
export type CalendarEntry = { id: string; version: number; action: string; status: string; kind: string; title: string; notes: string; startDate: string; endDate: string; author: string; changedAt: string };
export type ShopCalendar = { start: string; end: string; closures: Closure[]; limitedDays: LimitedDay[] };
/** The part of one day when work stops, from 0 to 1. */
export type Span = { closure: Closure; from: number; to: number; startsToday: boolean; endsToday: boolean };

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT = { weekday: "short", month: "short", day: "numeric" } as const, YEAR = { month: "short", day: "numeric", year: "numeric" } as const;

// MARK: Dates in words

export const weekdayOf = (day: string) => days.label(day, SHORT);
export const dated = (day: string) => days.label(day, YEAR);
export const stamped = (at: string | Date) => `${format(YEAR).format(new Date(at))} · ${days.clock(at)}`;
export const instant = (at: string | Date) => `${format(SHORT).format(new Date(at))} · ${days.clock(at)}`;
/** How far through the day a time is, from 0 to 1. */
export function portion(at: string | Date | number) {
  const [hour, minute] = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at)).split(":").map(Number);
  return (hour * 60 + minute) / 1440;
}
/** The month's cells, Sunday first, with empty ones before the 1st and after the last. */
export function cellsOf(month: string): (string | null)[] {
  const cells: (string | null)[] = Array(days.weekday(`${month}-01`) - 1).fill(null);
  for (let day = `${month}-01`; day.startsWith(month); day = days.shift(day, 1)) cells.push(day);
  while (cells.length % 7) cells.push(null);
  return cells;
}
export function stepMonth(month: string, by: number) {
  const [year, number] = month.split("-").map(Number), total = year * 12 + number - 1 + by;
  return `${String(Math.floor(total / 12)).padStart(4, "0")}-${String(total % 12 + 1).padStart(2, "0")}`;
}
export const clampMonth = (calendar: ShopCalendar, month: string) => { const first = calendar.start.slice(0, 7), last = calendar.end.slice(0, 7); return month < first ? first : month > last ? last : month; };

// MARK: Closures

export const isHoliday = (closure: Closure) => closure.kind === "holiday";
/** Weekly Shabbat labels are hidden unless asked for. */
const weeklyOnly = (closure: Closure) => !isHoliday(closure) && closure.festivalShabbat !== true;
export function spanText({ closure, startsToday, endsToday }: Span) {
  const from = `sundown at ${days.clock(closure.startsAt)}`, until = `until nightfall at ${days.clock(closure.endsAt)}`;
  return `${closure.name}. No work ${startsToday && endsToday ? `from ${from} ${until}` : startsToday ? `from ${from}` : endsToday ? until : "all day"}`;
}
function spansOf(calendar: ShopCalendar) {
  const found: Record<string, Span[]> = {};
  for (const closure of calendar.closures) {
    const first = days.of(closure.startsAt), last = days.of(closure.endsAt);
    for (const date of new Set([first, last, ...closure.days.map((one) => one.date)]))
      (found[date] ??= []).push({ closure, from: date === first ? portion(closure.startsAt) : 0, to: date === last ? portion(closure.endsAt) : 1, startsToday: date === first, endsToday: date === last });
  }
  return found;
}
/** The short labels closures put on days. */
export function labelsOf(calendar: ShopCalendar, weekly: boolean) {
  const found: Record<string, string[]> = {};
  for (const closure of calendar.closures) if (weekly || !weeklyOnly(closure)) {
    (found[closure.id] ??= []).push(`Sundown ${days.clock(closure.startsAt)}`);
    for (const day of closure.days) (found[day.date] ??= []).push(day.holiday ?? "Shabbat");
  }
  return found;
}
export const closuresIn = (calendar: ShopCalendar, list: string[], weekly: boolean) => { const set = new Set(list); return calendar.closures.filter((one) => (weekly || !weeklyOnly(one)) && (set.has(one.id) || one.days.some((day) => set.has(day.date)))); };
export const upcoming = (calendar: ShopCalendar, now: number) => calendar.closures.filter((one) => isHoliday(one) && Date.parse(one.endsAt) > now);

/** The holiday closures as a calendar file, the same as the website's. */
export function closuresFile(calendar: ShopCalendar) {
  const stamp = (at: string) => new Date(at).toISOString().replace(/[-:]/g, "").replace(".000", ""), plain = (text: string) => text.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[;,]/g, "\\$&");
  return new TextEncoder().encode(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Everwood//Company Calendar//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Everwood Holiday Closures",
    ...calendar.closures.filter(isHoliday).flatMap((one) => ["BEGIN:VEVENT", `UID:holiday-${one.id}@${new URL(SITE).host}`, `DTSTAMP:${stamp(`${calendar.start}T00:00:00Z`)}`, `DTSTART:${stamp(one.startsAt)}`, `DTEND:${stamp(one.endsAt)}`,
      `SUMMARY:${plain(`Closed · ${one.name}`)}`, "DESCRIPTION:Everwood closure. Times from Hebcal.com (CC BY 4.0).", "TRANSP:OPAQUE", "END:VEVENT"]), "END:VCALENDAR", ""].join("\r\n"));
}

export const limitedShort = (day: LimitedDay) => (day.rule === "chol-hamoed" ? "Chol HaMoed" : day.name);
export const limitedBadge = (day: LimitedDay) => (day.rule === "chol-hamoed" ? "Observance" : day.rule === "fast" ? "Fast day" : "Work custom");
export const limitedDetail = (day: LimitedDay) => (day.rule === "fast" ? "Jewish fast day. Plan around availability." : day.rule === "chol-hamoed" ? "Intermediate festival day. Melacha is permitted within the laws of Chol HaMoed."
  : "Customs vary. Many avoid routine work and leave time for the mitzvot of Purim.");

// MARK: Entries and search

export const activeEntry = (entry: CalendarEntry) => entry.status === "active";
export const kindName = (entry: CalendarEntry) => (entry.kind === "vacation" ? "Vacation" : "Note");
export const spanOf = (entry: CalendarEntry) => (entry.startDate === entry.endDate ? dated(entry.startDate) : `${weekdayOf(entry.startDate)} – ${dated(entry.endDate)}`);
export const covers = (entry: CalendarEntry, from: string, to = from) => entry.startDate <= to && entry.endDate >= from;
const ALIASES: Record<string, string> = { Pesach: "Passover", Shavuot: "Shavuos Pentecost", Sukkot: "Sukkos Booths Tabernacles", "Rosh Hashanah": "Rosh Hashana Jewish New Year", "Yom Kippur": "Day of Atonement", "Shemini Atzeret & Simchat Torah": "Shmini Atzeret Simchas Torah" };
export const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);
const has = (text: string, query: string) => { const lower = text.toLowerCase(); return wordsOf(query).every((word) => lower.includes(word)); };
export const findHolidays = (calendar: ShopCalendar, query: string) => calendar.closures.filter((one) => isHoliday(one) && has(`${one.name} ${ALIASES[one.name.split(" · ")[0]] ?? ""} ${one.id}`, query));
export const findEntries = (all: CalendarEntry[], query: string) => all.filter((one) => activeEntry(one) && has(`${one.kind} ${one.title} ${one.author} ${one.notes} ${one.startDate} ${one.endDate}`, query));

// MARK: The desk

const PATH = "/api/calendar/entries", TIMING = { idleMs: 300_000, openMs: 60_000 }, OFFLINE = "Couldn’t reach Everwood. Check your connection and try again.";
/** What the entry form is doing. The id stays the same through retries, so nothing is added twice. */
export type CalendarEdit = { mode: "create" | "update" | "cancel" | "restore"; entry: CalendarEntry | null; date: string; id: string };
export const newEdit = (mode: CalendarEdit["mode"], entry: CalendarEntry | null, date: string): CalendarEdit => ({ mode, entry, date, id: crypto.randomUUID() });

class CalendarDesk extends Model {
  calendar: ShopCalendar | null = null;
  spans: Record<string, Span[]> = {};
  limited: Record<string, LimitedDay> = {};
  entries: CalendarEntry[] | null = null;
  failed = false;
  notice = "";
  edit: CalendarEdit | null = null;
  history: { entry: CalendarEntry | null } | null = null;
  private checked = 0;
  private visit = 0;
  set(change: Partial<Pick<CalendarDesk, "notice" | "edit" | "history">>) { Object.assign(this, change); this.changed(); }
  follow() { if (Date.now() - this.checked >= (nav.page === "dashboard" && nav.section === "Calendar" ? TIMING.openMs : TIMING.idleMs)) void this.load(); }
  async load() {
    if (!store.viewer || !store.can("calendar")) return;
    this.checked = Date.now();
    const visit = this.visit;
    if (!this.calendar) {
      const { ok, data } = await send<ShopCalendar>("/api/calendar/closures");
      if (visit !== this.visit) return;
      if (ok && data?.closures) { this.calendar = data; this.spans = spansOf(data); this.limited = Object.fromEntries([...data.limitedDays].reverse().map((one) => [one.date, one])); }
    }
    const { status, data } = await send<{ entries: CalendarEntry[] }>(PATH);
    if (visit !== this.visit) return;
    if (status !== 200 || !Array.isArray(data?.entries)) { this.failed = true; return this.changed(); }
    this.failed = !this.calendar;
    this.entries ??= [];
    data.entries.forEach((one) => this.keep(one));
    this.changed();
  }
  private keep(entry: CalendarEntry) {
    const all = this.entries ?? [], before = all.find((one) => one.id === entry.id);
    if (before && before.version > entry.version) return;
    this.entries = [...all.filter((one) => one !== before), entry].sort((a, b) => (a.startDate === b.startDate ? (a.title < b.title ? -1 : a.title > b.title ? 1 : 0) : a.startDate < b.startDate ? -1 : 1));
  }
  /** Returns what went wrong, or "" once it is saved. */
  async save(edit: CalendarEdit, fields: { kind: string; title: string; notes: string; startDate: string; endDate: string }) {
    const { entry, mode } = edit;
    const { ok, status, data } = await send<{ entry?: CalendarEntry; error?: string }>(PATH, { method: entry ? "PATCH" : "POST", json: { author: store.viewer?.name ?? "", ...(mode === "create" || mode === "update" ? fields : {}),
      ...(entry ? { id: entry.id, version: entry.version, action: mode === "cancel" || mode === "restore" ? mode : "update" } : { id: edit.id }) } });
    if (!ok || !data?.entry) { if (status === 409) await this.load(); return data?.error ?? OFFLINE; }
    this.keep(data.entry);
    this.set({ notice: activeEntry(data.entry) ? "Saved to the calendar" : "Canceled. It stays in History." });
    return "";
  }
  /** Every version of one entry, newest first. */
  async versions(id: string) { const { status, data } = await send<{ history: CalendarEntry[] }>(PATH, { query: { entryId: id } }); return status === 200 && Array.isArray(data?.history) ? data.history.reverse() : null; }
  clear() { this.visit++; this.checked = 0; Object.assign(this, { calendar: null, spans: {}, limited: {}, entries: null, failed: false, notice: "", edit: null, history: null }); this.changed(); }
}
export const calendarDesk = new CalendarDesk();
board.follow(() => calendarDesk.follow());
atSignOut(() => calendarDesk.clear());
