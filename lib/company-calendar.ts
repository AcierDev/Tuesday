import generatedCalendar from "../config/company-calendar.generated.json";

export type ClosureDay = {
  date: string;
  holiday?: string;
  hebrewDate?: string;
  shabbat: boolean;
};

export type CalendarClosure = {
  id: string;
  kind: "holiday" | "shabbat";
  name: string;
  festivalShabbat?: boolean;
  startsAt: string;
  endsAt: string;
  days: ClosureDay[];
};

export type LimitedWorkDay = {
  date: string;
  name: string;
  hebrewDate: string;
  rule: "chol-hamoed" | "fast" | "custom";
};

type CompanyCalendar = {
  start: string;
  end: string;
  timeZone: string;
  closures: CalendarClosure[];
  limitedDays: LimitedWorkDay[];
};

export const companyCalendar = generatedCalendar as CompanyCalendar;

export type CalendarEntry =
  | { type: "cutoff"; date: string; closure: CalendarClosure }
  | { type: "closed"; date: string; closure: CalendarClosure; day: ClosureDay }
  | { type: "limited"; date: string; limited: LimitedWorkDay; closure?: undefined };

export type CalendarClosureSpan = {
  closure: CalendarClosure;
  start: number;
  end: number;
  startsToday: boolean;
  endsToday: boolean;
};

const localDayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: companyCalendar.timeZone,
  year: "numeric", month: "2-digit", day: "2-digit",
});
const localClockFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: companyCalendar.timeZone, hourCycle: "h23",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

export function hendersonDay(value: string | number | Date = new Date()): string {
  const parts = localDayFormat.formatToParts(new Date(value));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function hendersonClockPercent(value: string | number | Date): number {
  const parts = localClockFormat.formatToParts(new Date(value));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return (get("hour") * 60 + get("minute") + get("second") / 60) / 1440 * 100;
}

export function getCalendarClosureSpans(): Map<string, CalendarClosureSpan[]> {
  const spansByDay = new Map<string, CalendarClosureSpan[]>();
  for (const closure of companyCalendar.closures) {
    const firstDay = hendersonDay(closure.startsAt);
    const lastDay = hendersonDay(closure.endsAt);
    const start = hendersonClockPercent(closure.startsAt);
    const end = hendersonClockPercent(closure.endsAt);
    for (const date of new Set([firstDay, ...closure.days.map((day) => day.date), lastDay])) {
      const startsToday = date === firstDay;
      const endsToday = date === lastDay;
      const spans = spansByDay.get(date) ?? [];
      spans.push({ closure, start: startsToday ? start : 0, end: endsToday ? end : 100, startsToday, endsToday });
      spansByDay.set(date, spans);
    }
  }
  return spansByDay;
}

export function calendarDays(month: string): (string | null)[] {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5));
  const offset = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const cells = Math.ceil((offset + length) / 7) * 7;
  return Array.from({ length: cells }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= length ? `${month}-${String(day).padStart(2, "0")}` : null;
  });
}

export function getCalendarEntries(showShabbat: boolean): Map<string, CalendarEntry[]> {
  const entries = new Map<string, CalendarEntry[]>();
  const add = (entry: CalendarEntry) => {
    const day = entries.get(entry.date) ?? [];
    day.push(entry);
    entries.set(entry.date, day);
  };
  for (const closure of companyCalendar.closures) {
    if (closure.kind === "shabbat" && !closure.festivalShabbat && !showShabbat) continue;
    add({ date: closure.id, type: "cutoff", closure });
    for (const day of closure.days) add({ date: day.date, type: "closed", day, closure });
  }
  for (const limited of companyCalendar.limitedDays) {
    add({ date: limited.date, type: "limited", limited });
  }
  return entries;
}

export function nextHolidayClosure(value: string | number | Date): CalendarClosure | undefined {
  const timestamp = new Date(value).getTime();
  return companyCalendar.closures.find(
    (closure) => closure.kind === "holiday" && Date.parse(closure.endsAt) > timestamp
  );
}

const holidayAliases: Record<string, string> = {
  Pesach: "Passover",
  Shavuot: "Shavuos Pentecost",
  Sukkot: "Sukkos Booths Tabernacles",
  "Rosh Hashanah": "Rosh Hashana Jewish New Year",
  "Yom Kippur": "Day of Atonement",
  "Shemini Atzeret & Simchat Torah": "Shmini Atzeret Simchas Torah",
};

export function findHolidayClosures(query: string): CalendarClosure[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return companyCalendar.closures.filter((closure) => {
    if (closure.kind !== "holiday") return false;
    const base = closure.name.split(" · ")[0] ?? closure.name;
    const terms = `${closure.name} ${holidayAliases[base] ?? ""} ${closure.id}`.toLowerCase();
    return words.every((word) => terms.includes(word));
  });
}

export function holidayClosuresIcs(): string {
  const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]/g, "").replace(".000", "");
  const escape = (value: string) => value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[;,]/g, "\\$&");
  const events = companyCalendar.closures.filter((closure) => closure.kind === "holiday");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Everwood//Company Calendar//EN",
    "CALSCALE:GREGORIAN", "X-WR-CALNAME:Everwood Holiday Closures",
    ...events.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:holiday-${event.id}@everwoodpanel.com`,
      `DTSTAMP:${stamp(`${companyCalendar.start}T00:00:00Z`)}`,
      `DTSTART:${stamp(event.startsAt)}`,
      `DTEND:${stamp(event.endsAt)}`,
      `SUMMARY:${escape(`Closed · ${event.name}`)}`,
      "DESCRIPTION:Everwood closure. Times from Hebcal.com (CC BY 4.0).",
      "TRANSP:OPAQUE",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}
