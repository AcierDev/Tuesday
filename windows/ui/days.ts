// The shop's calendar, always in Las Vegas time. A day is written "2026-12-28".
export const SHOP_ZONE = "America/Los_Angeles";
const DAY_MS = 86_400_000, DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const kept = new Map<string, Intl.DateTimeFormat>();
/** This computer's own time zone. */
export const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Making a formatter is slow, so each one is kept. */
export function format(options: Intl.DateTimeFormatOptions, zone = SHOP_ZONE) {
  const key = zone + JSON.stringify(options);
  let made = kept.get(key);
  if (!made) kept.set(key, made = new Intl.DateTimeFormat("en-US", { ...options, timeZone: zone }));
  return made;
}
const zoned = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const number = (day: string) => { const found = DAY.exec(day); if (!found) return null; const at = Date.UTC(+found[1], +found[2] - 1, +found[3]); return new Date(at).toISOString().slice(0, 10) === day ? at / DAY_MS : null; };

export const days = {
  zone: SHOP_ZONE,
  today: (now: Date | number = new Date()) => zoned.format(now),
  /** The shop's day for a moment in time. */
  of: (at: Date | number | string) => zoned.format(new Date(at)),
  valid: (day: string) => number(day) !== null,
  shift: (day: string, count: number) => { const at = number(day); return at === null ? day : new Date((at + count) * DAY_MS).toISOString().slice(0, 10); },
  /** Whole calendar days, unaffected by clock changes. */
  between: (from: string, to: string) => { const a = number(from), b = number(to); return a === null || b === null ? null : b - a; },
  /** 1 is Sunday, 7 is Saturday. */
  weekday: (day: string) => { const at = number(day); return at === null ? 1 : new Date(at * DAY_MS).getUTCDay() + 1; },
  /** Such as "Jun 1". Other parts can be asked for, such as { weekday: "long" }. */
  label: (day: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) => { const at = number(day); return at === null ? day : format(options, "UTC").format(at * DAY_MS); },
  hour: (now: Date = new Date()) => Number(format({ hour: "numeric", hourCycle: "h23" }).format(now)),
  /** Such as "3:05 PM", in shop time. */
  clock: (at: Date | number | string) => format({ hour: "numeric", minute: "2-digit" }).format(new Date(at)),
  /** The moment a day and a time such as "08:00" name in shop time. */
  moment: (day: string, clock: string) => {
    const wall = Date.parse(`${day}T${clock}:00Z`), shown = (at: number) => { const parts = Object.fromEntries(format({ year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(at).map((one) => [one.type, Number(one.value)])); return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute); };
    const first = wall + (wall - shown(wall));
    // Asked twice, because the clocks may change in between.
    return new Date(first + (wall - shown(first)));
  },
  /** "08:00", in shop time. */
  time: (at: Date | number | string) => format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at)),
  /** Such as "Today at 3:05 PM" or "Mon, Jan 4, 2027 at 8:00 AM". */
  when: (at: Date | number | string, now: Date = new Date()) => {
    const day = days.of(at), away = days.between(days.today(now), day), name = away === 0 ? "Today" : away === 1 ? "Tomorrow" : away === -1 ? "Yesterday" : days.label(day, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    return `${name} at ${days.clock(at)}`;
  },
};
