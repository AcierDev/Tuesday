// Refresh the checked-in calendar from Hebcal's public CC BY 4.0 data.
// Run with node scripts/generate-company-calendar.mjs.
import { writeFile } from "node:fs/promises";

const location = "5505411"; // Henderson, Nevada
const timeZone = "America/Los_Angeles";
const firstYear = 2026;
const lastYear = 2029;
const start = `${firstYear}-01-01`;
const end = `${lastYear}-12-31`;
const dateKey = (value) => value.slice(0, 10);
const shiftDay = (date, days) => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return dateKey(value.toISOString());
};
const isShabbat = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 6;

async function hebcal(path, params) {
  const url = new URL(path, "https://www.hebcal.com");
  url.search = new URLSearchParams({ cfg: "json", geonameid: location, ...params }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Hebcal ${path} HTTP ${response.status}`);
  const data = await response.json();
  if (data.location?.tzid !== timeZone || String(data.location?.geonameid) !== location) {
    throw new Error(`Unexpected location in Hebcal ${path}`);
  }
  return data;
}

function festivalName(title) {
  if (/^Rosh Hashana/.test(title)) return "Rosh Hashanah";
  if (title === "Yom Kippur") return title;
  if (/^Sukkot/.test(title)) return "Sukkot";
  if (/^(Shmini Atzeret|Simchat Torah)$/.test(title)) return "Shemini Atzeret & Simchat Torah";
  if (/^Pesach (I|II)$/.test(title)) return "Pesach · First days";
  if (/^Pesach (VII|VIII)$/.test(title)) return "Pesach · Final days";
  if (/^Shavuot/.test(title)) return "Shavuot";
  throw new Error(`Unrecognized work-prohibited holiday: ${title}`);
}

function limitedDay(item, midday) {
  const name = item.title_orig ?? item.title;
  const common = { date: item.date, hebrewDate: item.hdate };
  if (name === "Erev Pesach") return { ...common, name, rule: "after-midday", at: midday };
  if (name.startsWith("Tish'a B'Av") || /^Tish.a B.Av/.test(name)) {
    return { ...common, name: "Tisha B’Av", rule: "before-midday", at: midday };
  }
  if (name === "Purim") return { ...common, name, rule: "custom" };
  if (name.includes("(CH''M)") || name.endsWith("(Hoshana Raba)")) {
    const title = name.endsWith("(Hoshana Raba)") ? "Hoshana Rabbah" : `${name.split(" ")[0]} · Chol HaMoed`;
    return { ...common, name: title, rule: "chol-hamoed" };
  }
}

const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
const items = [];
const sunset = {};
const midday = {};
for (const year of years) {
  const sources = await Promise.all([
    hebcal("/hebcal", { v: "1", year: String(year), maj: "on", min: "on", mf: "on", c: "on", b: "18", M: "on", geo: "geoname" }),
    hebcal("/zmanim", { start: `${year}-03-01`, end: `${year}-08-16` }),
    hebcal("/zmanim", { start: `${year}-08-17`, end: `${year}-12-31` }),
    hebcal("/zmanim", { start: `${year}-01-01`, end: shiftDay(`${year}-03-01`, -1) }),
  ]);
  items.push(...sources[0].items);
  for (const { times } of sources.slice(1)) {
    Object.assign(sunset, times.sunset);
    Object.assign(midday, times.chatzot);
  }
}

const candles = new Map(items.filter((item) => item.category === "candles")
  .map((item) => [dateKey(item.date), item.date]));
const nightfall = new Map(items.filter((item) => item.category === "havdalah")
  .map((item) => [dateKey(item.date), item.date]));
const holidayByDate = new Map(items.filter((item) => item.yomtov === true)
  .map((item) => [item.date, item]));
const intermediateDates = new Set(items.filter((item) => item.category === "holiday" &&
  limitedDay(item)?.rule === "chol-hamoed").map((item) => item.date));
const closedDates = new Set(holidayByDate.keys());
for (let date = start; date <= end; date = shiftDay(date, 1)) {
  if (isShabbat(date)) closedDates.add(date);
}

const blocks = [];
for (const date of [...closedDates].sort()) {
  const previous = blocks.at(-1);
  if (previous && shiftDay(previous.at(-1), 1) === date) previous.push(date);
  else blocks.push([date]);
}

const closures = blocks.map((dates) => {
  const eve = shiftDay(dates[0], -1);
  const startsAt = candles.get(eve);
  const sunsetAt = sunset[eve];
  const endsAt = nightfall.get(dates.at(-1));
  if (!startsAt || !sunsetAt || !endsAt || !(startsAt < sunsetAt && sunsetAt < endsAt)) {
    throw new Error(`Missing or invalid closure times for ${eve}`);
  }
  const holidays = dates.map((date) => holidayByDate.get(date)).filter(Boolean);
  const names = [...new Set(holidays.map((item) => festivalName(item.title)))];
  const days = dates.map((date) => {
    const holiday = holidayByDate.get(date);
    const name = holiday?.title.replace("Rosh Hashana", "Rosh Hashanah").replace("Shmini", "Shemini");
    return { date, holiday: name, hebrewDate: holiday?.hdate, shabbat: isShabbat(date) };
  });
  const festivalShabbat = names.length === 0 && dates.some((date) => intermediateDates.has(date));
  return { id: eve, kind: names.length ? "holiday" : "shabbat", name: names.join(" & ") ||
      (festivalShabbat ? "Shabbat · Chol HaMoed" : "Shabbat"), ...(festivalShabbat && { festivalShabbat }),
    startsAt, sunsetAt, endsAt, days };
});

const limitedDays = items.filter((item) => item.category === "holiday" && !closedDates.has(item.date))
  .map((item) => limitedDay(item, midday[item.date])).filter(Boolean);
if (limitedDays.some((day) => day.rule.endsWith("midday") && !day.at)) {
  throw new Error("Missing halachic midday for a limited-work day");
}

// Fail instead of silently replacing good coverage if the upstream shape changes.
for (const year of years) {
  const days = [...holidayByDate.keys()].filter((date) => date.startsWith(String(year)));
  if (days.length !== 13) throw new Error(`Expected 13 diaspora holiday days in ${year}`);
}

const data = { start, end, timeZone, closures, limitedDays };
// One row per event keeps the checked-in data readable and its diffs compact.
const json = JSON.stringify(data, null, 2).replace(/\n    \{[\s\S]*?\n    \}/g,
  (row) => "\n    " + JSON.stringify(JSON.parse(row)));
await writeFile(new URL("../config/company-calendar.generated.json", import.meta.url), json + "\n");
console.log(`Generated ${closures.length} closures and ${limitedDays.length} limited-work days through ${end}.`);
