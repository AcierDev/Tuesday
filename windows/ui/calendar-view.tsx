// The company calendar: closures, observances and the team's entries.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { askSpace } from "./ask-view.tsx";
import { askDesk } from "./ask.ts";
import { activeEntry, calendarDesk, cellsOf, clampMonth, closuresFile, closuresIn, covers, dated, findEntries, findHolidays, instant, isHoliday, kindName, labelsOf, limitedBadge, limitedDetail, limitedShort, MONTHS, newEdit, portion, spanOf, spanText, stamped, stepMonth, upcoming, WEEKDAYS, weekdayOf, wordsOf,
  type CalendarEdit, type CalendarEntry, type Closure, type LimitedDay, type ShopCalendar, type Span } from "./calendar.ts";
import { days } from "./days.ts";
import { Fits } from "./fits.tsx";
import { Area, Button, C, Checkbox, fade, Field, GhostLines, GhostPage, H, hex, HRule, MiniButton, PageTitle, Picker, PillButton, PillSwitch, Press, Sheet, Spacer, Symbol, T, V } from "./kit.tsx";
import { useModel, useOnShow } from "./model.ts";
import { openLink, saveFile } from "./native.ts";

const CLOSED = hex(0xf87171), ENTRY = hex(0x5eead4), LIMITED = hex(0xfcd34d), NOW = hex(0x67e8f9), REST = hex(0xa5b4fc), WARN = hex(0xffbf70), ICE = hex(0xbae6fd), CARD = hex(0x0f172a, 0.7);
const SIDE = 300, MINUTE_MS = 60_000, MOST = { title: 120, notes: 2000 }, HISTORY = { width: 520, height: 470 };
const HEBCAL = "https://www.hebcal.com/home/195/jewish-calendar-rest-api", LICENSE = "https://creativecommons.org/licenses/by/4.0/";
/** Draws again at each new minute. */
function useMinute() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setTimeout(() => setNow(Date.now()), MINUTE_MS - Date.now() % MINUTE_MS + 20); return () => clearTimeout(timer); }, [now]);
  return now;
}
const Retry = ({ text, again }: { text: string; again: () => void }) => <H gap={8} size={13} color={WARN}><T>{text}</T><Press style={{ textDecoration: "underline" }} onClick={again}>Try again</Press></H>;

export function CalendarView() {
  const desk = useModel(calendarDesk, askDesk), { calendar } = desk, [month, setMonth] = useState(days.today().slice(0, 7)), [picked, setPicked] = useState<string | null>(null), [year, setYear] = useState(false), [weekly, setWeekly] = useState(false), [query, setQuery] = useState(""), [marked, setMarked] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null), entries = (desk.entries ?? []).filter(activeEntry), searching = !!wordsOf(query).length, today = days.today(), addDate = picked ?? (today.startsWith(month) ? today : `${month}-01`);
  useOnShow(() => void desk.load());
  const jump = (day: string, marking: string | null = null) => { setMonth(calendar ? clampMonth(calendar, day.slice(0, 7)) : day.slice(0, 7)); setPicked(day); setMarked(marking); setYear(false); };
  const go = (to: string) => { setMonth(calendar ? clampMonth(calendar, to) : to); setPicked(null); setMarked(null); };
  /** Arrow keys move between the month's days. */
  const arrows = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!by) return;
    event.preventDefault();
    const next = picked ? days.shift(picked, by) : addDate;
    if (next.startsWith(month)) { setPicked(next); setMarked(null); }
  };
  const exportFile = async () => {
    if (!calendar) return desk.set({ notice: "Couldn’t reach Everwood. Check your connection and try again." });
    try { await saveFile("everwood-holiday-closures.ics", closuresFile(calendar)); } catch { desk.set({ notice: "Couldn’t save the file there." }); }
  };
  return <V grow bg={C.page} style={{ paddingBottom: askSpace() }}>
    <H gap={11} pad={[11, 20]} bg={C.header} style={{ flex: "none", borderBottom: `1px solid ${hex(0x1f2937)}` }}><PageTitle>Company Calendar</PageTitle><T size={12.5} color={C.quiet} lines={1}>Henderson, NV · Pacific time</T><Spacer />
      <label class="cal-find"><Symbol name="magnifyingglass" size={12} color={C.quiet} /><input placeholder="Find a holiday or entry" aria-label="Find a holiday or entry" value={query} onInput={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setQuery(""); } }} />{query && <Press label="Clear search" style={{ color: C.quiet }} onClick={() => setQuery("")}><Symbol name="xmark.circle" size={13} /></Press>}</label>
      <MiniButton icon="clock.arrow.circlepath" label="History of every entry" onClick={() => desk.set({ history: { entry: null } })} /><MiniButton icon="square.and.arrow.down" label="Save the holiday closures as a calendar file" onClick={() => void exportFile()} />
      <PillButton name="Add Entry" icon="plus" primary disabled={!calendar} onClick={() => desk.set({ edit: newEdit("create", null, addDate) })} /></H>
    {desk.notice && <H pad={[8, 20]} bg={hex(0x111827)} color={ENTRY} size={13.5} weight={500} style={{ flex: "none" }}><T>{desk.notice}</T><Spacer /><Press style={{ color: C.accent }} onClick={() => desk.set({ notice: "" })}>OK</Press></H>}
    {calendar ? <V gap={13} pad={16} grow><Coming calendar={calendar} jump={jump} />
      <H gap={13} align="stretch" grow style={{ minHeight: 0 }}>
        <V grow r={16} class="glass" style={{ overflow: "hidden", minHeight: 0 }}><Controls calendar={calendar} month={month} year={year} setYear={setYear} go={go} /><HRule />
          {year && desk.failed && <div style={{ paddingTop: 9, alignSelf: "center" }}><Retry text="Team entries couldn’t load." again={() => void desk.load()} /></div>}
          {year ? <YearGrid year={month.slice(0, 4)} picked={picked} entries={entries} openMonth={(one) => { setMonth(one); setPicked(null); setYear(false); }} openDay={jump} />
            : <div ref={grid} tabIndex={0} class="cal-focus" aria-label="Days" onKeyDown={arrows}><MonthGrid month={month} picked={picked} labels={labelsOf(calendar, weekly)} entries={entries} pick={(day) => { grid.current?.focus(); setMarked(null); setPicked(picked === day ? null : day); }} /></div>}
          <Legend year={year} weekly={weekly} setWeekly={setWeekly} /></V>
        {(!year || searching) && <V w={SIDE} r={16} class="glass quiet-scroll" pad={13} gap={10} scroll style={{ flex: "none" }}>{searching ? <Found calendar={calendar} entries={entries} query={query} jump={jump} />
          : <Schedule calendar={calendar} entries={entries} month={month} picked={picked} weekly={weekly} marked={marked} showMonth={() => { setPicked(null); setMarked(null); }} />}</V>}</H>
      <T size={11} color={C.quiet} lines={2}>Jewish holidays follow the Orthodox diaspora calendar through December {calendar.end.slice(0, 4)}. Everwood’s schedule uses local sundown and ends closures at nightfall. Dates and times from <Web url={HEBCAL}>Hebcal</Web> (<Web url={LICENSE}>CC BY 4.0</Web>).</T></V>
      : desk.failed ? <V grow align="center" justify="center" gap={11}><T size={17} weight={600}>The calendar couldn’t load</T><Button onClick={() => void desk.load()}>Try again</Button></V> : <GhostPage />}
    {desk.edit && <EntryForm key={desk.edit.id} edit={desk.edit} saved={jump} />}{desk.history && <HistorySheet from={desk.history.entry} />}</V>;
}
const Web = ({ url, children }: { url: string; children: string }) => <a href="#" title={url} onClick={(event) => { event.preventDefault(); openLink(url); }}>{children}</a>;

const LATER = [3, 2, 1, 0];
function Coming({ calendar, jump }: { calendar: ShopCalendar; jump: (day: string) => void }) {
  const now = useMinute(), coming = upcoming(calendar, now), closure = coming[0];
  if (!closure) return null;
  const open = Date.parse(closure.startsAt) <= now;
  const moment = (name: string, icon: string, at: string) => <V gap={3} style={{ flex: "none", whiteSpace: "nowrap" }}><H gap={7} size={11.5} color={C.muted}><Symbol name={icon} size={11.5} />{name}</H><T size={14} weight={600} mono>{instant(at)}</T></V>;
  return <Fits class="cal-next" content={closure.id + open} options={LATER.map((count) => () => <H gap={18}>
    <V gap={3} style={{ flex: count ? "none" : "0 1 auto" }}><T size={10.5} weight={600} color={ICE} style={{ letterSpacing: 1.1 }}>{open ? "CLOSED NOW" : "NEXT HOLIDAY CLOSURE"}</T><Press onClick={() => jump(open ? days.today() : closure.id)}><T size={19} weight={600} lines={1}>{closure.name}</T></Press></V><Spacer />
    {moment("Work stops at sundown", "sunset", closure.startsAt)}{moment("Ends at nightfall", "moon", closure.endsAt)}
    <H gap={7} style={{ flex: "none" }}>{coming.slice(1, 1 + count).map((later) => <button type="button" key={later.id} class="cal-later" onClick={() => jump(later.id)}><T size={12} weight={600}>{later.name}</T><T size={11} color={C.quiet}>{days.label(later.id)}</T></button>)}</H></H>)} />;
}
function Controls({ calendar, month, year, setYear, go }: { calendar: ShopCalendar; month: string; year: boolean; setYear: (on: boolean) => void; go: (month: string) => void }) {
  const [whole, part] = month.split("-"), step = year ? 12 : 1, first = +calendar.start.slice(0, 4), last = +calendar.end.slice(0, 4);
  const arrow = (icon: string, by: number, name: string) => {
    const to = stepMonth(month, by), off = year ? +to.slice(0, 4) < first || +to.slice(0, 4) > last : clampMonth(calendar, to) !== to;
    return <MiniButton icon={icon} label={name} disabled={off} onClick={() => go(to)} />;
  };
  return <H gap={7} pad={[9, 13]} style={{ flex: "none" }}>{arrow("chevron.left", -step, year ? "Previous year" : "Previous month")}
    {!year && <Picker label="Month" selected={+part} options={MONTHS.map((name, at) => ({ value: at + 1, name: name.slice(0, 3) }))} pick={(one) => go(`${whole}-${String(one).padStart(2, "0")}`)} />}
    <Picker label="Year" selected={+whole} options={Array.from({ length: last - first + 1 }, (_, at) => ({ value: first + at, name: String(first + at) }))} pick={(one) => go(`${one}-${part}`)} />
    {arrow("chevron.right", step, year ? "Next year" : "Next month")}<Spacer />
    <PillSwitch options={[{ value: 0, name: "Month" }, { value: 1, name: "Year" }]} selected={year ? 1 : 0} pick={(one) => setYear(one === 1)} /><Button onClick={() => { setYear(false); go(days.today().slice(0, 7)); }}>Today</Button></H>;
}
function Legend({ year, weekly, setWeekly }: { year: boolean; weekly: boolean; setWeekly: (on: boolean) => void }) {
  const key = (name: string, mark: ComponentChildren) => <H gap={6} style={{ flex: "none", whiteSpace: "nowrap" }}><span style={{ width: 11, height: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>{mark}</span>{name}</H>, dot = (color: string) => <span class="dot" style={{ width: 7, height: 7, background: color }} />;
  return <H gap={14} wrap pad={[11, 13]} size={11.5} color={C.muted} style={{ flex: "none", rowGap: 8 }}>{key("No work", <span style={{ width: 11, height: 11, borderRadius: 2, borderLeft: `2px solid ${CLOSED}`, background: hex(0xef4444, 0.25) }} />)}
    {!year && key("Current time", <span style={{ width: 2, height: 11, background: NOW }} />)}{key("Observance", dot(LIMITED))}{key("Team entry", dot(ENTRY))}<Spacer />{!year && <Checkbox on={weekly} onChange={setWeekly}>Weekly Shabbat labels</Checkbox>}</H>;
}

function Found({ calendar, entries, query, jump }: { calendar: ShopCalendar; entries: CalendarEntry[]; query: string; jump: (day: string, marking?: string | null) => void }) {
  const found = [...findHolidays(calendar, query).map((one) => ({ id: one.id, date: one.id, title: one.name, detail: `${dated(one.id)} · Sundown ${days.clock(one.startsAt)}`, entry: null as string | null })),
    ...findEntries(entries, query).map((one) => ({ id: one.id, date: one.startDate, title: one.title, detail: `${kindName(one)} · ${spanOf(one)}`, entry: one.id as string | null }))].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return <><T size={14} weight={600}>{found.length ? `${found.length} found` : "Nothing found. Try a name or a year."}</T>
    {found.map((one) => <button type="button" key={one.id} class="cal-hit" onClick={() => jump(one.date, one.entry)}><T size={13.5} weight={600} lines={1}>{one.title}</T><T size={12} color={C.quiet} lines={1}>{one.detail}</T></button>)}</>;
}
function Schedule({ calendar, entries, month, picked, weekly, marked, showMonth }: { calendar: ShopCalendar; entries: CalendarEntry[]; month: string; picked: string | null; weekly: boolean; marked: string | null; showMonth: () => void }) {
  const desk = calendarDesk, list = picked ? [picked] : cellsOf(month).filter((one): one is string => !!one), shown = entries.filter((one) => covers(one, list[0], list[list.length - 1])), closures = closuresIn(calendar, list, weekly || !!picked), limited = list.flatMap((day) => desk.limited[day] ?? []);
  const items = [...shown.map((one) => ({ date: one.startDate, card: <EntryCard key={`e${one.id}`} entry={one} marked={marked === one.id} /> })), ...closures.map((one) => ({ date: one.id, card: <ClosureCard key={`c${one.id}`} closure={one} /> })),
    ...limited.map((one) => ({ date: one.date, card: <LimitedCard key={`l${one.date}`} day={one} /> }))].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return <><H gap={10} size={12.5} weight={600}><T size={15} weight={600}>{picked ? weekdayOf(picked) : `${MONTHS[+month.slice(5) - 1]} schedule`}</T><Spacer />
      {picked && <><Press style={{ color: ENTRY, flex: "none" }} onClick={() => desk.set({ edit: newEdit("create", null, picked) })}>Add here</Press><Press style={{ color: C.accent, flex: "none" }} onClick={showMonth}>Show month</Press></>}</H>
    {desk.failed && <Retry text="Team entries couldn’t load." again={() => void desk.load()} />}{items.map((one) => one.card)}
    {!items.length && <T size={13} color={C.quiet} style={{ padding: "18px 0" }}>{picked ? "Nothing on this date." : "No closures or team entries this month."}</T>}</>;
}
const Badge = ({ text, tint }: { text: string; tint: string }) => <span class="cal-badge" style={{ color: tint, background: fade(tint, 0.14) }}>{text}</span>;
const Card = ({ tint, marked, gap, children }: { tint: string; marked?: boolean; gap: number; children: ComponentChildren }) => <V gap={gap} pad={12} r={12} bg={fade(tint, 0.05)} border={fade(tint, marked ? 0.9 : 0.2)}>{children}</V>;
const LimitedCard = ({ day }: { day: LimitedDay }) => <Card tint={LIMITED} gap={5}><H gap={8}><Badge text={limitedBadge(day)} tint={LIMITED} /><T size={12} color={C.quiet}>{weekdayOf(day.date)}</T></H><T size={14} weight={600}>{day.name}</T><T size={12.5} color={C.muted}>{limitedDetail(day)}</T></Card>;
function ClosureCard({ closure }: { closure: Closure }) {
  const row = (name: string, at: string) => <V gap={1}><T size={12} color={C.quiet}>{name}</T><T size={13} weight={600} color={ICE} mono>{instant(at)}</T></V>;
  return <Card tint={REST} gap={7}><H gap={8}><Badge text="Closed" tint={REST} />{isHoliday(closure) && closure.days.some((one) => one.shabbat) && <T size={12} color={C.quiet}>Includes Shabbat</T>}</H><T size={14} weight={600}>{closure.name}</T>
    {row("Work stops at sundown", closure.startsAt)}{row("Closure ends at nightfall", closure.endsAt)}
    {isHoliday(closure) && closure.days.map((day) => <H key={day.date} gap={4} size={11.5} color={C.quiet}><T lines={1}>{weekdayOf(day.date)} · {day.holiday ?? "Shabbat"}</T><Spacer /><T wide>{day.hebrewDate ?? ""}</T></H>)}</Card>;
}
function EntryCard({ entry, marked }: { entry: CalendarEntry; marked: boolean }) {
  const open = (mode: CalendarEdit["mode"]) => calendarDesk.set({ edit: newEdit(mode, entry, entry.startDate) });
  return <Card tint={ENTRY} marked={marked} gap={5}><H gap={8}><Badge text={kindName(entry)} tint={ENTRY} /><T size={12} color={C.muted} lines={1}>{spanOf(entry)}</T></H><T size={14} weight={600}>{entry.title}</T>{entry.notes && <T size={13} color={C.muted} select style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{entry.notes}</T>}
    <H gap={13} size={12} weight={500} color={C.accent}><Press onClick={() => open("update")}>Edit</Press><Press onClick={() => calendarDesk.set({ history: { entry } })}>History</Press><Press onClick={() => open("cancel")}>Cancel entry</Press></H></Card>;
}

const helpFor = (date: string, spans: Span[], entries: CalendarEntry[]) => [weekdayOf(date), ...spans.map(spanText), calendarDesk.limited[date]?.name, ...entries.map((one) => one.title)].filter(Boolean).join("\n");
function MonthGrid({ month, picked, labels, entries, pick }: { month: string; picked: string | null; labels: Record<string, string[]>; entries: CalendarEntry[]; pick: (day: string) => void }) {
  const cells = cellsOf(month), today = days.today(), now = useMinute();
  const tag = (key: string, text: string, tint: string) => <span key={key} class="cal-tag" style={{ color: tint, backgroundImage: `linear-gradient(${fade(tint, 0.16)}, ${fade(tint, 0.16)})` }}>{text}</span>;
  return <div class="cal-month" style={{ gridTemplateRows: `28px repeat(${cells.length / 7}, minmax(52px, 1fr))` }}>{WEEKDAYS.map((day) => <b key={day}>{day}</b>)}
    {cells.map((date, at) => {
      if (!date) return <span key={at} class="off" />;
      const spans = calendarDesk.spans[date] ?? [], marks = entries.filter((one) => covers(one, date)), limited = calendarDesk.limited[date];
      return <button type="button" key={date} tabIndex={-1} class={`${at % 7 === 0 || at % 7 === 6 ? "rest" : ""}${picked === date ? " on" : ""}`} title={helpFor(date, spans, marks)} aria-pressed={picked === date} onClick={() => pick(date)}>
        {date === today && <i style={{ left: `${portion(now) * 100}%`, width: 2, background: NOW }} />}
        {spans.map((one) => <i key={one.closure.id} style={{ left: `${one.from * 100}%`, width: `${Math.max(0, one.to - one.from) * 100}%`, background: hex(0xef4444, 0.2), borderLeft: one.startsToday ? `2px solid ${CLOSED}` : undefined, borderRight: one.endsToday ? `2px solid ${CLOSED}` : undefined }} />)}
        <span class={`cal-date${date === today ? " now" : ""}`}>{+date.slice(8)}</span>
        {(labels[date] ?? []).map((one, index) => tag(`c${index}`, one, hex(0xfecaca)))}{limited && tag("l", limitedShort(limited), LIMITED)}{!!marks.length && tag("e", marks.length === 1 ? marks[0].title : `${marks.length} team entries`, ENTRY)}</button>;
    })}</div>;
}
function YearGrid({ year, picked, entries, openMonth, openDay }: { year: string; picked: string | null; entries: CalendarEntry[]; openMonth: (month: string) => void; openDay: (day: string) => void }) {
  const today = days.today();
  return <div class="cal-year">{MONTHS.map((name, at) => { const month = `${year}-${String(at + 1).padStart(2, "0")}`; return <V key={name} gap={5} pad={11} r={12} bg={hex(0x020617, 0.45)} border="rgb(255 255 255 / 10%)"><Press onClick={() => openMonth(month)}><T size={13.5} weight={600}>{name}</T></Press>
    <div class="cal-small">{WEEKDAYS.map((day) => <b key={day} aria-hidden="true">{day[0]}</b>)}{cellsOf(month).map((date, cell) => {
      if (!date) return <span key={cell} />;
      const spans = calendarDesk.spans[date] ?? [], marks = entries.filter((one) => covers(one, date)), holiday = spans.some((one) => isHoliday(one.closure)), now = date === today;
      return <button type="button" key={date} title={helpFor(date, spans, marks)} onClick={() => openDay(date)} style={{ color: now ? NOW : spans.length ? hex(0xfee2e2) : C.muted, background: hex(0xef4444, holiday ? 0.35 : spans.length ? 0.15 : 0), boxShadow: now || picked === date ? `inset 0 0 0 1px ${now ? NOW : ICE}` : undefined }}>{+date.slice(8)}
        <i>{!!marks.length && <u style={{ background: ENTRY }} />}{calendarDesk.limited[date] && <u style={{ background: LIMITED }} />}</i></button>;
    })}</div></V>; })}</div>;
}

const VERBS = { create: "Add entry", update: "Save changes", cancel: "Cancel entry", restore: "Restore entry" };
function EntryForm({ edit, saved }: { edit: CalendarEdit; saved: (day: string, marking: string | null) => void }) {
  const { entry, mode } = edit, { calendar } = calendarDesk, [kind, setKind] = useState(entry?.kind ?? "vacation"), [title, setTitle] = useState(entry?.title ?? ""), [notes, setNotes] = useState(entry?.notes ?? ""), [start, setStart] = useState(edit.date), [end, setEnd] = useState(entry?.endDate ?? edit.date), [saving, setSaving] = useState(false), [problem, setProblem] = useState("");
  const writing = mode === "create" || mode === "update", name = title.trim(), first = calendar?.start ?? "2026-01-01", last = calendar?.end ?? "2029-12-31", close = () => calendarDesk.set({ edit: null });
  const good = days.valid(start) && days.valid(end) && start >= first && end <= last && start <= end;
  const save = async () => {
    setSaving(true);
    const trouble = await calendarDesk.save(edit, { kind, title: name, notes: notes.trim(), startDate: start, endDate: end });
    setSaving(false);
    if (trouble) return setProblem(trouble);
    if (mode !== "cancel") saved(start, entry?.id ?? edit.id);
    close();
  };
  return <Sheet label={VERBS[mode]} w={HISTORY.width} pad={22} onClose={close}><V gap={14}><PageTitle>{mode === "update" ? "Edit Entry" : VERBS[mode]}</PageTitle>
    {writing ? <><H><PillSwitch options={[{ value: "vacation", name: "Vacation" }, { value: "note", name: "Company note" }]} selected={kind} pick={setKind} /></H>
      <Field focus label="Title" placeholder={kind === "vacation" ? "Sam on vacation" : "Shop maintenance"} value={title} max={MOST.title} onInput={setTitle} />
      <H gap={18}><H gap={8}><T>First day</T><Field type="date" label="First day" width={132} min={first} maxDay={last} value={start} onInput={(day) => { setStart(day); if (day && end < day) setEnd(day); }} /></H><H gap={8}><T>Last day</T><Field type="date" label="Last day" width={132} min={start || first} maxDay={last} value={end} onInput={setEnd} /></H></H>
      <T size={12.5} color={C.quiet}>Details, if any</T><Area plain label="Details" placeholder="" min={84} max={84} value={notes} onInput={(text) => setNotes(text.slice(0, MOST.notes))} style={{ padding: 6, borderRadius: 8, fontSize: 13.5, background: hex(0x0f172a), overflowY: "auto" }} /></>
      : <><T size={15} weight={600}>{entry?.title}</T><T size={13.5} color={C.muted}>{mode === "cancel" ? "It comes off the calendar and stays in History, where it can be restored." : "It goes back on the calendar."}</T></>}
    <H gap={10}><T size={12.5} color={problem ? WARN : C.quiet}>{problem || "Your name goes in the history."}</T><Spacer /><Button cancel onClick={close}>Back</Button><Button main disabled={saving || (writing && (!name || !good))} onClick={() => void save()}>{saving ? "Saving…" : VERBS[mode]}</Button></H></V></Sheet>;
}
const ACTIONS: Record<string, string> = { created: "Added", updated: "Edited", canceled: "Canceled", restored: "Restored" };
function HistorySheet({ from }: { from: CalendarEntry | null }) {
  const desk = useModel(calendarDesk), [entry, setEntry] = useState(from), [versions, setVersions] = useState<CalendarEntry[] | null>(null), [failed, setFailed] = useState(false), latest = desk.entries?.find((one) => one.id === entry?.id), close = () => desk.set({ history: null }), turn = useRef(0);
  const read = async () => {
    const now = ++turn.current;
    if (!entry) return desk.load();
    setFailed(false); setVersions(null);
    const found = await desk.versions(entry.id);
    if (now === turn.current) { setVersions(found); setFailed(!found); }
  };
  useEffect(() => { void read(); return () => { turn.current++; }; }, [entry?.id]);
  const row = (item: CalendarEntry, above: string) => <V gap={3} pad={11} r={10} bg={CARD}>{above && <T size={12} color={C.quiet}>{above}</T>}<T size={14} weight={600}>{item.title}</T><T size={12} color={ENTRY}>{kindName(item)} · {spanOf(item)}</T>{item.notes && <T size={13} color={C.muted} style={{ whiteSpace: "pre-wrap" }}>{item.notes}</T>}</V>;
  const all = [...(desk.entries ?? [])].sort((a, b) => (a.changedAt > b.changedAt ? -1 : 1)), retry = <Retry text="The history couldn’t load." again={() => void read()} />;
  return <Sheet label="Calendar history" w={HISTORY.width} h={HISTORY.height} pad={22} onClose={close}><V gap={13} grow><H><PageTitle>{entry ? "Entry History" : "Calendar History"}</PageTitle><Spacer />{entry && <Button onClick={() => { setEntry(null); setVersions(null); }}>All entries</Button>}</H>
    <V gap={8} grow scroll>{entry ? versions ? versions.map((one) => <div key={one.version}>{row(one, `${ACTIONS[one.action] ?? one.action} by ${one.author} · ${stamped(one.changedAt)}`)}</div>) : failed ? retry : <GhostLines rows={3} />
      : <>{desk.failed ? retry : !desk.entries ? <GhostLines rows={3} /> : !all.length && <T size={13.5} color={C.quiet}>No entries have been added yet.</T>}{all.map((one) => <button type="button" key={one.id} onClick={() => setEntry(one)}>{row(one, activeEntry(one) ? "" : "Canceled")}</button>)}</>}</V>
    <H>{latest && !activeEntry(latest) && <Button onClick={() => desk.set({ history: null, edit: newEdit("restore", latest, latest.startDate) })}>Restore entry</Button>}<Spacer /><Button main onClick={close}>Done</Button></H></V></Sheet>;
}
