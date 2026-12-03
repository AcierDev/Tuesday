import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CalendarYearOverview } from "../components/company-calendar/CalendarYearOverview";
import { getCalendarClosureSpans } from "../lib/company-calendar";
import type { CalendarNote } from "../lib/company-calendar-entries";

const spans = getCalendarClosureSpans();
const noop = () => undefined;

function entry(input: Pick<CalendarNote, "id" | "kind" | "status" | "startDate" | "endDate">): CalendarNote {
  return { ...input, version: 1, action: "created", title: input.id, notes: "", author: "Test", changedAt: "2028-01-01T00:00:00Z" };
}

test("the year overview renders all twelve mini-months and includes every closure date", () => {
  const markup = renderToStaticMarkup(<CalendarYearOverview year={2028} today="2028-02-29" selection="2028-12-03"
    notes={[]} closureSpans={spans} onOpenMonth={noop} onOpenDay={noop} />);

  assert.equal(markup.match(/data-year-month="2028-\d{2}"/g)?.length, 12);
  assert.equal(markup.match(/data-year-day="2028-\d{2}-\d{2}"/g)?.length, 366);
  for (const [date] of spans) {
    if (date.startsWith("2028-")) {
      assert.match(markup, new RegExp(`data-year-day="${date}"[^>]*data-year-closure="true"`));
    }
  }
  assert.match(markup, /data-year-day="2028-02-29"[^>]*aria-current="date"/);
  assert.match(markup, /data-year-day="2028-12-03"[^>]*data-year-selected="true"/);
  assert.match(markup, /data-year-day="2028-04-11"[^>]*data-year-holiday="true"[^>]*title="Apr 11, 2028\. Pesach · First days\. Work prohibited"/);
  assert.match(markup, /data-year-day="2028-12-02"[^>]*title="Dec 2, 2028\. Shabbat\. Work prohibited"/);
  assert.doesNotMatch(markup, /data-year-day="2028-12-02"[^>]*data-year-holiday/);
  assert.match(markup, /data-year-day="2028-04-13"[^>]*data-year-observance="true"/);
  assert.doesNotMatch(markup, /data-year-day="2028-04-13"[^>]*data-year-closure/);
  assert.match(markup, /Apr 13, 2028\. Pesach · Chol HaMoed/);
  assert.match(markup, /Open February 2028\. \d+ dates with work prohibited/);
});

test("the year overview distinguishes active vacations and company notes across month boundaries", () => {
  const notes = [
    entry({ id: "Vacation", kind: "vacation", status: "active", startDate: "2028-01-31", endDate: "2028-02-02" }),
    entry({ id: "Company note", kind: "note", status: "active", startDate: "2028-02-02", endDate: "2028-02-02" }),
    entry({ id: "Canceled", kind: "vacation", status: "canceled", startDate: "2028-02-01", endDate: "2028-02-09" }),
  ];
  const markup = renderToStaticMarkup(<CalendarYearOverview year={2028} today="2028-02-29" selection={null}
    notes={notes} closureSpans={spans} onOpenMonth={noop} onOpenDay={noop} />);

  assert.match(markup, /data-year-day="2028-01-31"[^>]*data-year-vacation="true"/);
  assert.match(markup, /data-year-day="2028-02-02"[^>]*data-year-vacation="true"[^>]*data-year-note="true"/);
  assert.doesNotMatch(markup, /data-year-day="2028-02-03"[^>]*data-year-vacation/);
  assert.match(markup, /Open February 2028\. \d+ dates with work prohibited\. 1 vacation\. 1 company note/);
});
