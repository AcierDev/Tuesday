// Stats: every page the server prepares, the activity feed, the weekly report and the morning briefing.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { askSpace } from "./ask-view.tsx";
import { askDesk } from "./ask.ts";
import { days } from "./days.ts";
import { Button, C, fade, Field, Ghost, GhostLines, H, hex, nothingOpen, PageTitle, PillSwitch, Press, Sheet, Spacer, Spinner, Symbol, T, V, white } from "./kit.tsx";
import { saved, useModel, useOnShow, usePageShown, useSaved } from "./model.ts";
import { send } from "./native.ts";
import { atSignOut, nav } from "./nav.ts";
import { BarsCard, CombinedCard, Empty, HeatCard, LineCard, MapCard, StatsCard, toneOf } from "./stats-charts.tsx";
import { detailOf, GROUPS, nameOf, openStats, OWN, progressOf, reportWeek, statsDesk, type Activity, type Block, type Card, type Cell, type Choices, type Goal, type Grade, type Meter, type Part, type Report, type StatsPage, type Table, type Tile } from "./stats.ts";
import { store } from "./store.ts";

const SIDE = 168, HEADER = 58, LINE = hex(0x1f2937), BAD = hex(0xf87171);
const Failed = ({ text, again }: { text: string; again: () => void }) => <V grow align="center" justify="center" gap={11}><T size={17} weight={600}>{text}</T><Button onClick={again}>Try again</Button></V>;

export function StatsView() {
  const desk = useModel(statsDesk, askDesk), { page } = desk, shown = desk.shown(page), choices = OWN.has(page) ? null : shown?.choices, failed = desk.failed.has(desk.key);
  useOnShow(() => void desk.refresh());
  return <V grow bg={C.page}>
    <H gap={11} h={HEADER} pad={[0, 20]} bg={C.header} style={{ flex: "none", borderBottom: `1px solid ${LINE}` }}><PageTitle>Stats</PageTitle><Spacer />{choices && <>{desk.waiting(page) && <Spinner />}<RangePicker choices={choices} value={desk.ranges[page] ?? choices.value} /></>}</H>
    <H grow align="stretch" style={{ minHeight: 0 }}><V w={SIDE} pad={[14, 10]} gap={15} scroll class="no-bar" style={{ flex: "none" }}>{GROUPS.map((group) => <V gap={1} align="start" key={group.name} style={{ flex: "none" }}>
      <b class="stat-group" style={{ color: hex(group.color), background: hex(group.color, 0.15) }}>{group.name.toUpperCase()}</b>
      {group.pages.map(([id, name]) => { const on = id === page; return <Press key={id} on={on} class="stat-page" style={{ color: on ? "#fff" : undefined, background: on ? hex(group.color, 0.17) : undefined, boxShadow: on ? `inset 2px 0 0 ${hex(group.color, 0.9)}` : undefined }} onClick={() => openStats(id)}>{name}</Press>; })}</V>)}</V>
      <div style={{ width: 1, background: LINE, flex: "none" }} />
      {page === "activity" ? <ActivityFeed /> : page === "weekly" ? <WeeklyReport /> : shown && (desk.pages[desk.key] || !failed) ? <PageOf key={page} page={shown} /> : failed ? <Failed text="These numbers couldn’t load" again={() => void desk.load(page)} /> : <GhostStats />}</H></V>;
}
function RangePicker({ choices: { options }, value }: { choices: Choices; value: string }) {
  const pick = (key: string) => statsDesk.pick(key);
  if (!options.some((one) => one.group)) return <PillSwitch options={options.map((one) => ({ value: one.key, name: one.label }))} selected={value} pick={pick} />;
  return <span class="picker"><select aria-label="Time range" value={value} onChange={(event) => pick(event.currentTarget.value)}>{[["rolling", "Rolling"], ["calendar", "Calendar"]].map(([group, name]) => <optgroup key={group} label={name}>{options.filter((one) => one.group === group).map((one) => <option key={one.key} value={one.key}>{one.label}</option>)}</optgroup>)}</select><Symbol name="chevron.down" size={10} /></span>;
}
const Heading = ({ page }: { page: StatsPage }) => <V gap={5} pad={[0, 0, 3, 0]} style={{ flex: "none" }}><T size={11} weight={500} color={C.quiet} style={{ letterSpacing: 0.8 }}>{page.eyebrow.toUpperCase()}</T>
  <H gap={9} align="baseline" wrap><T size={page.big ? 46 : 25} weight={page.big ? 700 : 600} color={toneOf(page.tone) ?? "#fff"} mono style={{ lineHeight: 1.2 }}>{page.headline}</T>{page.unit && <T size={18} weight={500} color={C.quiet}>{page.unit}</T>}</H>
  {page.notes?.map((note) => <T key={note} size={14} color={C.muted}>{note}</T>)}</V>;
const PageOf = ({ page }: { page: StatsPage }) => <div class="stat-body" style={{ paddingBottom: 20 + askSpace() }}><Heading page={page} /><Blocks blocks={page.blocks} /></div>;

const Blocks = ({ blocks }: { blocks: Block[] }) => <>{blocks.map((block, at) => <BlockOf key={`${at}${block.kind}`} block={block} />)}</>;
function BlockOf({ block }: { block: Block }) {
  switch (block.kind) {
    case "tiles": return <Tiles tiles={block.tiles} />;
    case "line": return <LineCard line={block} />;
    case "combined": return <CombinedCard {...block} />;
    case "bars": return <BarsCard data={block} />;
    case "meters": return <Meters {...block} />;
    case "cards": return <Cards {...block} />;
    case "table": return <TableCard table={block} />;
    case "parts": return <Parts {...block} />;
    case "grades": return <Even least={270} gap={13}>{block.grades.map((one) => <GradeCard key={one.label} grade={one} />)}</Even>;
    case "heat": return <HeatCard {...block} />;
    case "map": return <MapCard places={block.states} />;
    case "goals": return <>{block.goals.map((one) => <GoalCard key={one.key} goal={one} />)}</>;
    case "report": return <ReportCard report={block} />;
    case "text": return block.quiet ? <>{block.lines.map((line) => <T key={line} size={12} color={C.quiet} style={{ lineHeight: 1.45 }}>{line}</T>)}</> : <StatsCard title={block.title}>{block.lines.map((line, at) => <T key={at} size={13.5} color={C.muted} select style={{ lineHeight: 1.45 }}>{line}</T>)}</StatsCard>;
    default: return null;
  }
}
/** Boxes side by side that share the width evenly, with each row as tall as its tallest. */
const Even = ({ least, gap, children }: { least: number; gap: number; children: ComponentChildren }) => <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${least}px), 1fr))`, gap }}>{children}</div>;
/** One line that gets smaller, down to `least` of its size, before it's cut off. */
function Shrinks({ least, size, children, ...look }: { least: number; size: number; children: string; weight: number; color: string; mono?: boolean; style?: Record<string, string | number> }) {
  const box = useRef<HTMLDivElement>(null), [share, setShare] = useState(1);
  useLayoutEffect(() => {
    const now = box.current!, words = now.firstElementChild as HTMLElement;
    const measure = () => { const range = document.createRange(); range.selectNodeContents(words); const wide = range.getBoundingClientRect().width / (parseFloat(getComputedStyle(words).fontSize) / size); if (wide && now.clientWidth) setShare(Math.max(least, Math.min(1, now.clientWidth / wide))); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(now);
    return () => watch.disconnect();
  }, [children]);
  return <div ref={box} style={{ minWidth: 0, display: "flex", height: Math.round(size * 1.25), alignItems: "center" }}><T {...look} size={size * share} lines={1}>{children}</T></div>;
}
const Tiles = ({ tiles }: { tiles: Tile[] }) => <Even least={150} gap={11}>{tiles.map((tile) => {
  const face = <><Shrinks least={0.75} size={10.5} weight={600} color={C.quiet} style={{ letterSpacing: 0.5 }}>{tile.label.toUpperCase()}</Shrinks><Shrinks least={0.6} size={21} weight={700} color={toneOf(tile.tone) ?? "#fff"} mono>{tile.value}</Shrinks><T size={11.5} color={C.quiet} lines={2} style={{ minHeight: 14 }}>{tile.sub ?? " "}</T></>;
  return tile.open ? <Press key={tile.label} class="stat-tile glass" help={`Open ${tile.open === "planner" ? "Planner" : nameOf(tile.open) ?? "this page"}`} onClick={() => openStats(tile.open!)}>{face}</Press> : <div key={tile.label} class="stat-tile glass">{face}</div>; })}</Even>;

const ReportCard = ({ report }: { report: Report }) => { const color = toneOf(report.tone) ?? hex(0x94a3b8); return <StatsCard>
  <H align="start"><T size={17} weight={600}>{report.title}</T><Spacer min={8} />{report.badge && <span class="stat-badge" style={{ color, background: fade(color, 0.12), boxShadow: `inset 0 0 0 1px ${fade(color, 0.35)}` }}>{report.badge}</span>}</H>
  {report.text && <T size={14} color={hex(0xe2e8f0)} select style={{ lineHeight: 1.45 }}>{report.text}</T>}{!!report.tiles.length && <Tiles tiles={report.tiles} />}{report.notes.map((note) => <T key={note} size={12} color={C.quiet}>{note}</T>)}</StatsCard>; };
const Track = ({ share, color, h = 7 }: { share: number; color: string; h?: number }) => <div style={{ flex: "none", height: h, borderRadius: 99, background: white(0.07), overflow: "hidden" }}><div style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%`, height: "100%", borderRadius: 99, background: color }} /></div>;
const Swatch = ({ colors, w, h }: { colors: string[]; w?: number; h: number }) => <div style={{ display: "flex", flex: "none", width: w, height: h, borderRadius: 4, overflow: "hidden" }}>{colors.map((color, at) => <i key={at} style={{ flex: 1, background: color }} />)}</div>;
const Meters = ({ title, rows, empty }: { title: string; rows: Meter[]; empty: string }) => <StatsCard title={title}>{!rows.length && <Empty text={empty} />}{rows.map((row) => <V key={row.label} gap={6} pad={[3, 0]}><H><T size={13.5} weight={600} color={row.tinted ? row.color : "#fff"} lines={1}>{row.label}</T><Spacer min={8} /><T size={12.5} color={C.quiet} lines={1} mono>{row.detail}</T></H><Track share={row.share / 100} color={row.color} h={9} /></V>)}</StatsCard>;
const Cards = ({ title, cards, empty }: { title: string; cards: Card[]; empty: string }) => <StatsCard title={title}>{!cards.length ? <Empty text={empty} /> : <Even least={140} gap={10}>{cards.map((card) => <V key={card.title} gap={5} pad={11} r={11} bg={white(0.04)} justify="flex-end">
  {!!card.swatch?.length && <Swatch colors={card.swatch} h={9} />}<T size={12.5} weight={500} color={C.muted} lines={1} help={card.title}>{card.title}</T><H gap={4} align="baseline"><T size={19} weight={700} mono>{card.value}</T>{card.unit && <T size={12} color={C.quiet}>{card.unit}</T>}</H>
  {card.detail && <T size={11.5} color={C.quiet} lines={1}>{card.detail}</T>}{typeof card.share === "number" && <Track share={card.share / 100} color={card.color} h={5} />}</V>)}</Even>}</StatsCard>;

function TableCard({ table: { title, count, columns, rows, empty } }: { table: Table }) {
  const side = (column: number) => (columns[column]?.right ? "flex-end" : "flex-start");
  return <StatsCard title={title} note={count}>{!rows.length ? <Empty text={empty} /> : <V>
    {columns.some((one) => one.title) && <H gap={12} pad={[0, 9, 7, 9]} size={11.5} weight={500} color={C.quiet}>{columns.map((one, column) => <T key={column} style={{ flex: "1 1 0", textAlign: one.right ? "right" : undefined }}>{one.title}</T>)}</H>}
    {rows.map((row, index) => <H key={index} gap={12} pad={[7, 9]} r={7} size={13.5} class="stat-row" bg={index % 2 ? undefined : white(0.035)}>{row.map((cell, column) => <H key={column} grow justify={side(column)}><CellOf cell={cell} right={!!columns[column]?.right} /></H>)}</H>)}</V>}</StatsCard>;
}
function CellOf({ cell, right }: { cell: Cell; right: boolean }) {
  if (cell.status) { const color = cell.color || hex(0x94a3b8); return <T size={11.5} weight={600} color={color} lines={1} style={{ padding: "0 8px", lineHeight: "21px", borderRadius: 7, background: fade(color, 0.13) }}>{cell.text}</T>; }
  return <H gap={8}>{!!cell.swatch?.length && <Swatch colors={cell.swatch} w={44} h={11} />}<T weight={!cell.tone || cell.tone === "neutral" ? 400 : 600} color={toneOf(cell.tone) ?? (cell.quiet ? C.quiet : "#fff")} mono select lines={3} style={{ textAlign: right ? "right" : undefined }}>{cell.text}</T>{cell.sub && <T color={C.quiet}>{cell.sub}</T>}</H>;
}
/** Parts smaller than this many points have no number on them. */
const LABELED = 6;
/** The health score as one bar, split by where its points come from. */
function Parts({ parts, lost }: { parts: Part[]; lost: number }) {
  const key = (color: string, name: string, points: string) => <H key={name} gap={7} size={12.5} style={{ whiteSpace: "nowrap" }}><i class="stat-key" style={{ background: color }} /><T>{name}</T><T color={C.quiet} mono>{points}</T></H>;
  return <StatsCard><div class="stat-parts">{parts.map((part) => <b key={part.label} style={{ width: `${part.earned}%`, background: part.color }}>{part.earned >= LABELED && Math.round(part.earned)}</b>)}<b class="lost">{lost >= LABELED && `−${Math.trunc(lost)}`}</b></div>
    <div class="stat-keys" style={{ rowGap: 5 }}>{parts.map((part) => key(part.color, part.label, `${Math.round(part.earned)}/${Math.trunc(part.weight)}`))}{lost > 0 && key(white(0.15), "Lost", String(Math.trunc(lost)))}</div></StatsCard>;
}
function GradeCard({ grade }: { grade: Grade }) {
  const color = toneOf(grade.tone) ?? "#fff", fact = (name: string, value: string, tint: string) => <V grow gap={2}><T size={10} weight={500} color={C.quiet}>{name}</T><T size={13.5} weight={600} color={tint}>{value}</T></V>;
  return <StatsCard><H gap={8} align="baseline"><T size={14} weight={600}>{grade.label}</T><Spacer /><T size={21} weight={700} color={color}>{grade.earned}</T><T size={12} color={C.quiet}>{grade.weight}</T></H><Track share={grade.share / 100} color={color} /><H gap={8} align="start">{fact("ACTUAL", grade.actual, color)}{fact("TARGET", grade.target, "#fff")}</H><T size={12.5} color={C.quiet}>{grade.hint}</T></StatsCard>;
}
/** A target the person sets for themselves. Kept on this computer, as the website keeps it in the browser. */
function GoalCard({ goal }: { goal: Goal }) {
  const [target, setTarget] = useSaved(`stats.goal.${goal.key}`, goal.target), [typed, setTyped] = useState<string | null>(null), { share, met } = progressOf(goal.actual, target), color = hex(met ? 0x34d399 : 0xfbbf24), known = typeof goal.actual === "number";
  const keep = () => { const next = Number(typed?.replace(/,/g, "")); if (typed?.trim() && Number.isFinite(next)) setTarget(next); setTyped(null); };
  return <StatsCard><H gap={9} size={13}><T size={15} weight={600}>{goal.label}</T><Spacer min={8} /><T color={C.quiet}>target</T><span onBlurCapture={keep}><Field label={`${goal.label} target`} placeholder="Target" value={typed ?? target.toLocaleString("en-US")} onInput={setTyped} onEnter={keep} width={72} style={{ textAlign: "right" }} /></span><T color={C.quiet}>{goal.unit}</T></H>
    <H size={13.5}><T><span style={{ color: C.quiet }}>Actual: </span><b style={{ fontWeight: 600 }}>{known ? goal.actual!.toFixed(1) : goal.hint ?? "—"}</b></T><Spacer />{known && <T weight={600} color={color}>{met ? "On target" : "Below target"}</T>}</H><Track share={share} color={color} /></StatsCard>;
}

const FEED = 100, KINDS = [["all", "All"], ["status_change", "Status"], ["create", "Created"], ["update", "Updated"], ["delete", "Deleted"]].map(([value, name]) => ({ value, name }));
const LOOKS: Record<string, [string, string]> = { create: ["Created", hex(0x34d399)], update: ["Updated", hex(0xcbd5e1)], delete: ["Deleted", BAD], status_change: ["Status", hex(0x38bdf8)], restore: ["Restored", hex(0xfbbf24)] };
const WHEN = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** Everything that changed on orders, newest first. */
function ActivityFeed() {
  const { changedAt } = useModel(statsDesk), [kind, setKind] = useState("all"), [feed, setFeed] = useState<{ rows: Activity[]; total: number } | null>(null), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false), asked = useRef(kind), first = useRef(changedAt);
  const load = async (held: Activity[] = []) => {
    const of = asked.current;
    setBusy(true);
    const { status, data } = await send<{ activities: Activity[]; total: number }>("/api/activities", { query: { limit: String(FEED), skip: String(held.length), includeTotal: "1", ...(of === "all" ? {} : { type: of }) } });
    if (of !== asked.current) return;
    setBusy(false);
    if (status !== 200 || !Array.isArray(data?.activities)) return setFailed(true);
    const seen = new Set(held.map((one) => one._id));
    setFeed({ rows: [...held, ...data.activities.filter((one) => !seen.has(one._id))], total: data.total }); setFailed(false);
  };
  useEffect(() => { asked.current = kind; void load(); return () => { asked.current = ""; }; }, [kind]);
  useEffect(() => { if (first.current !== changedAt) { first.current = changedAt; if (feed && feed.rows.length <= FEED && !busy) void load(); } }, [changedAt]);
  return <V grow><H align="flex-end" pad={[16, 20]} style={{ flex: "none" }}><V gap={5}><T size={11} weight={500} color={C.quiet} style={{ letterSpacing: 0.8 }}>ACTIVITY FEED</T><T size={25} weight={600} style={{ lineHeight: 1.2 }}>{feed ? `${feed.total.toLocaleString("en-US")} events` : "—"}</T></V><Spacer min={8} />
    <PillSwitch options={KINDS} selected={kind} pick={(next) => { if (next === kind) return; setKind(next); setFeed(null); setFailed(false); }} /></H>
    {feed ? <V grow scroll pad={[0, 20, 20 + askSpace(), 20]}>{!feed.rows.length && <Empty text="No activity." />}{feed.rows.map((one) => <Change key={one._id} one={one} />)}
      {feed.rows.length < feed.total && <div style={{ padding: 14, alignSelf: "center" }}><Button disabled={busy} onClick={() => void load(feed.rows)}>{busy ? "Loading…" : `Show ${Math.min(FEED, feed.total - feed.rows.length)} more`}</Button></div>}</V>
      : failed ? <Failed text="The activity feed couldn’t load" again={() => void load()} /> : <div style={{ padding: 20 }}><GhostLines rows={9} /></div>}</V>;
}
function Change({ one }: { one: Activity }) {
  const [name, color] = LOOKS[one.type] ?? [one.type.replace(/(^|[_ ])(\w)/g, (_, gap: string, letter: string) => gap + letter.toUpperCase()), C.quiet], about = one.metadata, detail = detailOf(one);
  return <H gap={13} align="start" pad={[9, 0]} size={13.5} class="stat-row" style={{ flex: "none", borderBottom: `1px solid ${white(0.06)}` }}><T size={11} weight={600} color={color} style={{ width: 66, flex: "none", paddingTop: 2 }}>{name.toUpperCase()}</T>
    <V gap={2}><T><span style={{ fontWeight: 500 }}>{about?.customerName ?? "—"}</span><span style={{ color: C.quiet }}>{[about?.design, about?.size].filter(Boolean).map((part) => ` · ${part}`).join("")}</span></T>{detail && <T size={12.5} color={C.quiet} select style={{ overflowWrap: "anywhere" }}>{detail}</T>}</V><Spacer min={8} />
    <T size={12.5} color={C.quiet} mono wide>{WHEN.format(one.timestamp)}</T></H>;
}

/** The reading code stays in memory until the person signs out or the app closes. */
let readCode = "";
atSignOut(() => { readCode = ""; });
const OFFLINE = "Couldn’t reach the server. Try again.", REFUSED = 401;
/** The week's report. The server asks for its reading code. */
function WeeklyReport() {
  const [week, setWeek] = useState(() => reportWeek(days.today())), [code, setCode] = useState(readCode), [page, setPage] = useState<StatsPage | null>(null), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  const [records, setRecords] = useState(""), [writeCode, setWriteCode] = useState(""), [imported, setImported] = useState(""), [importing, setImporting] = useState(false);
  const load = async () => {
    if (busy || !code) return;
    setBusy(true); setProblem("");
    const { status, data } = await send<StatsPage & { error?: string }>("/api/reporting/weekly", { query: { ...week, as: "page" }, bearer: code });
    setBusy(false);
    if (status === 200 && Array.isArray(data?.blocks)) { readCode = code; return setPage(data); }
    setPage(null);
    setProblem(!status ? OFFLINE : status === REFUSED ? "That token wasn’t accepted." : data?.error ?? "The report couldn’t load.");
  };
  const add = async () => {
    setImporting(true); setImported("");
    const { ok, status, data } = await send<{ imported?: number; error?: string }>("/api/reporting/records", { method: "POST", body: records, type: "application/json", bearer: writeCode });
    setImporting(false);
    if (!ok) return setImported(!status ? OFFLINE : data?.error ?? "The import didn’t work.");
    const count = data?.imported ?? 0;
    setImported(`${count} record${count === 1 ? "" : "s"} imported. Load the report again to see ${count === 1 ? "it" : "them"}.`); setRecords("");
  };
  const field = (name: string, box: ComponentChildren, width: number) => <V gap={4} style={{ flex: `0 1 ${width}px`, minWidth: 90 }}><T size={12} color={C.quiet}>{name}</T>{box}</V>;
  return <div class="stat-body" style={{ paddingBottom: 20 + askSpace() }}>{page && <Heading page={page} />}
    <StatsCard title="Weekly Report"><H gap={12} align="flex-end">{field("Start", <Field label="Start" placeholder="YYYY-MM-DD" value={week.start} onInput={(start) => setWeek({ ...week, start })} />, 110)}{field("End", <Field label="End" placeholder="YYYY-MM-DD" value={week.end} onInput={(end) => setWeek({ ...week, end })} />, 110)}
      {field("Read token", <Field label="Read token" type="password" value={code} onInput={setCode} onEnter={() => void load()} />, 200)}<Button disabled={busy || !code} onClick={() => void load()}>{busy ? "Loading…" : "Load report"}</Button></H>
      <T size={12} color={C.quiet}>The token is the server’s REPORTING_READ_TOKEN. The app forgets it when it quits.</T>{problem && <T size={13.5} color={BAD}>{problem}</T>}</StatsCard>
    {page && <Blocks blocks={page.blocks} />}
    <StatsCard title="Import records"><T size={12.5} color={C.quiet}>Paste the records as JSON. Importing changes the reports for everyone.</T><textarea class="stat-records" aria-label="Records" spellcheck={false} value={records} onInput={(event) => setRecords(event.currentTarget.value)} />
      <H gap={12} align="flex-end">{field("Write token", <Field label="Write token" type="password" value={writeCode} onInput={setWriteCode} />, 200)}<Button disabled={importing || !writeCode || !records} onClick={() => void add()}>{importing ? "Importing…" : "Import"}</Button>{imported && <T size={13} color={C.muted}>{imported}</T>}</H></StatsCard></div>;
}
const GhostStats = () => <V grow gap={15} pad={20} class="shimmer" aria-label="Loading"><Ghost w={120} h={11} /><Ghost w={260} h={30} r={8} /><H gap={11}>{[0, 1, 2, 3].map((one) => <Ghost key={one} h={78} r={13} />)}</H><Ghost h={250} r={16} /><Ghost h={160} r={16} /></V>;

const BRIEFING = { startHour: 7, everyMs: 30_000, width: 700, tall: 420 };
/** The website's morning briefing. It shows once a day after 7 AM, on Orders or Planner. */
export function MorningBriefing() {
  const [report, setReport] = useState<Report | null>(null), here = usePageShown(), { section, page } = useModel(nav);
  useEffect(() => setReport(null), [section]);
  useEffect(() => {
    if (!here || page !== "dashboard") return;
    let left = false;
    const key = `briefing.day.${store.viewer?.username ?? ""}`;
    // Only while the person is looking and nothing else is open.
    const due = () => !left && statsDesk.allowed && days.hour() >= BRIEFING.startHour && document.hasFocus() && nothingOpen() && saved.read(key, "") !== days.today();
    const check = async () => {
      if (!due()) return;
      const today = days.today(), { ok, data } = await send<{ pending?: boolean; report?: { date: string } | null }>("/api/stats/delivery-briefing");
      if (!ok || data?.pending || data?.report?.date !== today) return;
      await statsDesk.load("overview");
      const found = statsDesk.shown("overview")?.blocks.find((one) => one.kind === "report");
      if (!found || !due()) return;
      saved.write(key, today);
      setReport(found);
    };
    void check();
    const timer = setInterval(() => void check(), BRIEFING.everyMs);
    return () => { left = true; clearInterval(timer); };
  }, [here, page, section]);
  const close = () => setReport(null);
  return report && <Sheet label="Your morning briefing" w={BRIEFING.width} pad={22} onClose={close}><V gap={14}><PageTitle>Your morning briefing</PageTitle><T size={13.5} color={C.muted}>Today’s delivery outlook and priorities.</T><V scroll maxH={BRIEFING.tall}><ReportCard report={report} /></V><H><Spacer /><Button main onClick={close}>Got it</Button></H></V></Sheet>;
}
