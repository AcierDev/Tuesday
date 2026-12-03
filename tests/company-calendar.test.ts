import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calendarDays,
  companyCalendar,
  findHolidayClosures,
  getCalendarClosureSpans,
  getCalendarEntries,
  hendersonClockPercent,
  hendersonDay,
  holidayClosuresIcs,
  nextHolidayClosure,
} from "../lib/company-calendar";

test("covers all 13 diaspora festival days annually through 2029", () => {
  assert.equal(companyCalendar.start, "2026-01-01");
  assert.equal(companyCalendar.end, "2029-12-31");
  for (const year of ["2026", "2027", "2028", "2029"]) {
    const holidays = companyCalendar.closures.filter(
      (closure) => closure.kind === "holiday" && closure.startsAt.startsWith(year)
    );
    assert.equal(holidays.length, 7, year);
    assert.equal(holidays.flatMap((closure) => closure.days).filter((day) => day.holiday).length, 13, year);
  }
});

test("Pesach uses Henderson sundown and uninterrupted Shabbat with one cutoff on the eve", () => {
  const first = nextHolidayClosure("2027-04-21T19:30:00-07:00");
  assert.equal(first?.name, "Pesach · First days");
  assert.equal(first.startsAt, "2027-04-21T19:19:00-07:00");
  assert.equal(first.endsAt, "2027-04-24T20:02:00-07:00");
  assert.deepEqual(first.days.map((day) => day.date), ["2027-04-22", "2027-04-23", "2027-04-24"]);
  assert.deepEqual(getCalendarEntries(false).get("2027-04-21")?.map((entry) => entry.type), ["cutoff"]);
});

test("consecutive Shabbat and Yom Tov close from Friday without reopening on Saturday", () => {
  const closure = nextHolidayClosure("2029-05-18T12:00:00-07:00");
  assert.equal(closure?.name, "Shavuot");
  assert.equal(closure.startsAt, "2029-05-18T19:42:00-07:00");
  assert.equal(closure.endsAt, "2029-05-21T20:28:00-07:00");
  assert.equal(getCalendarEntries(false).get("2029-05-19")?.[0]?.type, "closed");
});

test("weekly Shabbat is optional, with no limited-work label during a full closure", () => {
  assert.equal(getCalendarEntries(false).get("2029-12-29"), undefined);
  assert.equal(getCalendarEntries(true).get("2029-12-29")?.[0]?.closure?.endsAt, "2029-12-29T17:17:00-08:00");
  const pesachShabbat = getCalendarEntries(false).get("2027-04-24");
  assert.equal(pesachShabbat?.[0]?.type, "closed");
  assert.ok(pesachShabbat?.every((entry) => entry.type !== "limited"));
  assert.equal(getCalendarEntries(false).get("2028-04-15")?.[0]?.closure?.name, "Shabbat · Chol HaMoed");
});

test("the day timeline positions local clock times proportionally, including seconds", () => {
  assert.equal(hendersonClockPercent("2026-12-04T02:00:00Z"), 75);
  assert.equal(hendersonClockPercent("2026-07-04T01:00:00Z"), 75);
  assert.equal(hendersonClockPercent("2026-12-04T08:00:00Z"), 0);
  assert.ok(hendersonClockPercent("2026-12-04T02:00:01Z") > 75);
});

test("weekly Shabbat spans Friday sundown and Saturday nightfall with optional labels hidden", () => {
  const spans = getCalendarClosureSpans();
  const friday = spans.get("2026-12-04")?.[0];
  const saturday = spans.get("2026-12-05")?.[0];
  assert.equal(getCalendarEntries(false).has("2026-12-05"), false);
  assert.equal(friday?.closure.kind, "shabbat");
  assert.ok(friday);
  assert.ok(saturday);
  assert.deepEqual([friday.start, friday.end, friday.startsToday, friday.endsToday],
    [(16 * 60 + 25) / 1440 * 100, 100, true, false]);
  assert.deepEqual([saturday.start, saturday.end, saturday.startsToday, saturday.endsToday],
    [0, (17 * 60 + 7) / 1440 * 100, false, true]);
  const saturdayDate = new Date("2026-01-03T12:00:00Z");
  while (hendersonDay(saturdayDate) <= companyCalendar.end) {
    const date = hendersonDay(saturdayDate);
    assert.ok(spans.get(date)?.some((span) => span.closure.days.some((day) => day.date === date && day.shabbat)), date);
    saturdayDate.setUTCDate(saturdayDate.getUTCDate() + 7);
  }
});

test("continuous closures shade entire intervening days while weekday Chol HaMoed stays open", () => {
  const spans = getCalendarClosureSpans();
  for (const date of ["2027-04-22", "2027-04-23"]) {
    const span = spans.get(date)?.[0];
    assert.ok(span);
    assert.deepEqual([span.start, span.end, span.startsToday, span.endsToday], [0, 100, false, false]);
  }
  assert.ok(spans.get("2027-04-24")?.[0]?.endsToday);
  assert.equal(spans.has("2026-04-06"), false);
  assert.ok(spans.has("2028-04-15"));
});

test("month grids and local date are independent of the browser time zone", () => {
  assert.equal(hendersonDay("2029-01-01T07:59:00Z"), "2028-12-31");
  assert.equal(hendersonDay("2029-01-01T08:00:00Z"), "2029-01-01");
  const leapFebruary = calendarDays("2028-02");
  assert.equal(leapFebruary.length % 7, 0);
  assert.equal(leapFebruary.filter(Boolean).length, 29);
  assert.equal(leapFebruary[2], "2028-02-01");
  assert.equal(nextHolidayClosure("2030-01-01T00:00:00-08:00"), undefined);
});

test("calendar export includes timed closures with time zone offsets applied", () => {
  const calendar = holidayClosuresIcs();
  assert.equal(calendar.match(/BEGIN:VEVENT/g)?.length, 28);
  assert.match(calendar, /DTSTART:20270422T021900Z\r\nDTEND:20270425T030200Z/);
  assert.doesNotMatch(calendar, /SUMMARY:Closed · Shabbat\r\n/);
  assert.ok(calendar.endsWith("END:VCALENDAR\r\n"));
});

test("holiday search handles common alternate names and years", () => {
  assert.deepEqual(findHolidayClosures("  passover 2028 ").map((closure) => closure.id),
    ["2028-04-10", "2028-04-16"]);
  assert.equal(findHolidayClosures("Simchat Torah 2029")[0]?.id, "2029-09-30");
  assert.equal(findHolidayClosures("rosh hashana 2027")[0]?.id, "2027-10-01");
  assert.equal(findHolidayClosures("Thanksgiving").length, 0);
});
