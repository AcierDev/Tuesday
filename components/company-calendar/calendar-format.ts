import { companyCalendar, hendersonDay } from "@/lib/company-calendar";

const shortDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
});
const datedYear = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", month: "short", day: "numeric", year: "numeric",
});
const localTime = new Intl.DateTimeFormat("en-US", {
  timeZone: companyCalendar.timeZone, hour: "numeric", minute: "2-digit",
});

export const calendarDate = (day: string, includeYear = false) =>
  (includeYear ? datedYear : shortDate).format(new Date(`${day.slice(0, 10)}T12:00:00Z`));
export const calendarTime = (value: string) => localTime.format(new Date(value));
export const calendarInstant = (value: string, includeYear = false) =>
  `${calendarDate(hendersonDay(value), includeYear)} · ${calendarTime(value)}`;
export const calendarSpan = (start: string, end: string) =>
  start === end ? calendarDate(start, true) : `${calendarDate(start)} – ${calendarDate(end, true)}`;

export const calendarMonthNames = ["January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December"];

export const calendarControl = "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/10 bg-slate-900/80 px-3 text-sm font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-default disabled:opacity-40";
export const calendarPrimary = "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-sky-300 px-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-200 disabled:cursor-default disabled:opacity-50";
