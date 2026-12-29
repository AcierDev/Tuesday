// The production planner: unscheduled work on the left and the week's days beside it.
import { useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { askSpace } from "./ask-view.tsx";
import { askDesk } from "./ask.ts";
import { board } from "./board.ts";
import { days } from "./days.ts";
import { Fits } from "./fits.tsx";
import { Button, C, Confirm, contextMenu, draggable, GhostLines, H, hex, HRule, menu, PageTitle, PillButton, PillSwitch, placeOf, Popover, Press, Spacer, Symbol, T, Tiny, useDrop, useKey, V } from "./kit.tsx";
import { useModel, useOnShow } from "./model.ts";
import { allowed, nav, ordersScreen } from "./nav.ts";
import { DesignPill, DueMark, OrderTags, OrderTitle, showsFullText, SizePill } from "./order-parts.tsx";
import { dueLabel, markingWorking, moving, stageOf, working, type Changes, type Order, type Stage } from "./orders.ts";
import { columnOf, dateOf, dayOfOrder, emptyWeek, EVERY_DAY, gluedUp, historyOf, idsOf, moved, pinToggled, plannerDesk, squaresOf, without, WORKDAYS, type PastWeek } from "./planner.ts";

const SIDE = 232, CELLS = 15, PAST = { width: 340, height: 460 }, LINE = hex(0x1f2937), BLUE = 0x3b82f6, WARN = hex(0xffbf70);
const dash = (width: number, on: number, off: number, color: string) => <svg width="100%" height={width} style={{ display: "block" }}><line x1="0" x2="100%" y1={width / 2} y2={width / 2} stroke={color} stroke-width={width} stroke-dasharray={`${on} ${off}`} /></svg>;

export function PlannerView() {
  const desk = useModel(plannerDesk, board, askDesk), [clearing, setClearing] = useState(false), count = idsOf(desk.week).length;
  useOnShow(() => { if (desk.weekKey !== desk.thisWeek) desk.select(desk.thisWeek); void desk.load(); });
  useKey(desk.canUndo ? "ctrl+z" : "", () => desk.undo()); useKey(desk.canRedo ? "ctrl+shift+z" : "", () => desk.redo()); useKey(desk.canRedo ? "ctrl+y" : "", () => desk.redo());
  const name = desk.weekKey === desk.thisWeek ? "This Week" : desk.weekKey === desk.nextWeek ? "Next Week" : `Week of ${days.label(desk.weekKey)}`;
  return <V grow bg={C.page}>
    <Header name={name} onClear={() => setClearing(true)} empty={!count} />
    {desk.notice && <H pad={[8, 20]} bg={hex(0x111827)} color={WARN} size={13.5} weight={500}><T>{desk.notice}</T><Spacer /><Press style={{ color: C.accent }} onClick={() => desk.say("")}>OK</Press></H>}
    {!desk.weeks && desk.failed ? <V grow align="center" justify="center" gap={11}><T size={17} weight={600}>The planner couldn’t load</T><Button onClick={() => void desk.load()}>Try again</Button></V>
      : <H grow align="stretch" style={{ minHeight: 0 }}><Waiting orders={desk.unscheduled} loading={!desk.weeks} /><div style={{ width: 1, background: LINE, flex: "none" }} />
        <div class="grow" style={{ paddingBottom: askSpace(), display: "flex" }}><div class="plan-days" key={desk.weekKey}>{WORKDAYS.map((day) => <DayColumn key={day} day={day} loading={!desk.weeks} />)}</div></div></H>}
    {clearing && <Confirm title={`Clear ${name.toLowerCase()}?`} text={`${count} ${count === 1 ? "order goes" : "orders go"} back to Unscheduled. You can undo this with Ctrl+Z.`} action="Clear week" danger onYes={() => desk.edit((week) => ({ ...week, schedule: emptyWeek(week.weekKey).schedule }))} onClose={() => setClearing(false)} />}</V>;
}
function Header({ name, onClear, empty }: { name: string; onClear: () => void; empty: boolean }) {
  const desk = plannerDesk, [past, setPast] = useState<DOMRect | null>(null);
  const bar = (calendar: boolean, tight = false) => <H gap={11} class="plan-bar"><PageTitle>{tight ? "Planner" : "Production Planner"}</PageTitle>
    {allowed("Orders") && <PillSwitch options={[{ value: "Orders", name: "Orders" }, { value: "Planner", name: "Planner" }]} selected="Planner" pick={(one) => nav.open(one as "Orders" | "Planner")} />}
    {calendar && allowed("Calendar") && <CalendarPill />}
    <div class="pills"><button type="button" title="Switch between this week and next week" style={{ color: C.text }} onClick={() => desk.select(desk.weekKey === desk.thisWeek ? desk.nextWeek : desk.thisWeek)}>{name}</button>
      <button type="button" title="Look at past weeks" aria-label="Past weeks" style={{ width: 28, padding: 0, color: C.text, background: C.pillOn, display: "grid", placeItems: "center" }} onClick={(event) => setPast(placeOf(event))}><Symbol name="clock.arrow.circlepath" size={12} weight={2.4} /></button></div>
    <Spacer />
    <span style={{ flex: "none", opacity: desk.past ? 0.5 : 1 }}><PillButton name={desk.planning ? "Planning…" : "Auto-plan"} icon="wand.and.stars" primary disabled={desk.past || desk.planning || !desk.weeks} onClick={() => void desk.autoPlan()} help="Fills this week and next with unscheduled work, by due date. Pinned and started orders stay put." /></span>
    <button type="button" class="pill-button plan-clear" disabled={empty} onClick={onClear}><Symbol name="arrow.counterclockwise" size={12} weight={2.4} />{tight ? "Clear" : "Clear Week"}</button></H>;
  return <div style={{ flex: "none", padding: "11px 20px", background: C.header, borderBottom: `1px solid ${LINE}` }}><Fits content={`${name}${desk.planning}`} style={{ margin: "-6px 0", padding: "6px 0" }} options={[() => bar(true), () => bar(false), () => bar(false, true)]} />
    {past && <Popover at={past} w={PAST.width} h={PAST.height} onClose={() => setPast(null)}><PastWeeks pick={(key) => { setPast(null); desk.select(key); }} /></Popover>}</div>;
}
export const CalendarPill = () => <button type="button" class="calendar-pill" onClick={() => nav.open("Calendar")}><Symbol name="calendar" size={12} weight={2.4} />Company Calendar</button>;

/** Orders with no day yet. */
function Waiting({ orders, loading }: { orders: Order[]; loading: boolean }) {
  const desk = plannerDesk, { over, spot } = useDrop({ drop: (id) => desk.edit((week) => without(week, id)) }), kept = orders.filter((one) => desk.excluded.has(one.id)), free = orders.filter((one) => !desk.excluded.has(one.id));
  // A pinned card stays where it is until it is unpinned.
  const card = (order: Order, pinned: boolean) => <div key={order.id} {...draggable(order.id, !pinned)}><PlanCard order={order} pinned={pinned} pinHelp={pinned ? "Let Auto-plan schedule this" : "Keep here. Auto-plan skips it."} onPin={() => void desk.exclude(order.id, !pinned)} /></div>;
  return <V w={SIDE} bg={over ? LINE : hex(0x111827)} style={{ flex: "none" }} {...spot}>
    <H align="start" pad={[11, 14]}><V gap={2}><T size={14} weight={600}>Unscheduled</T><T size={11.5} color={C.quiet} wide>Drag onto a day to schedule.</T></V><Spacer /><span class="plan-count">{orders.length}</span></H>
    <div style={{ height: 1, flex: "none", background: LINE }} />
    <V gap={8} pad={10} grow scroll>{loading ? <GhostLines rows={6} /> : !orders.length && <T size={13} color={C.quiet} center style={{ paddingTop: 26 }}>Everything has a day.</T>}
      {!!kept.length && <><PinnedLabel>Pinned (skipped by Auto-plan)</PinnedLabel>{kept.map((one) => card(one, true))}{!!free.length && <PinnedLine />}</>}{free.map((one) => card(one, false))}</V></V>;
}
const PinnedLabel = ({ children }: { children: ComponentChildren }) => <H gap={5} color={hex(0xfbbf24)}><span class="dot" style={{ width: 4, height: 4, background: hex(0xf59e0b) }} /><T size={10} weight={600} style={{ letterSpacing: 0.4, textTransform: "uppercase" }}>{children}</T></H>;
const PinnedLine = () => <div style={{ padding: "3px 0", flex: "none" }}>{dash(2, 5, 4, hex(0xb45309, 0.5))}</div>;
/** The Mac's small check box. */
const Tick = ({ on }: { on: boolean }) => <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true">{on ? <><rect x=".5" y=".5" width="12" height="12" rx="3" fill="currentColor" /><path d="M3.6 6.8 5.7 9l3.8-5" fill="none" stroke="#0b1120" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></> : <rect x="1" y="1" width="11" height="11" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.1" />}</svg>;

function DayColumn({ day, loading }: { day: string; loading: boolean }) {
  const desk = plannerDesk, [painting, setPainting] = useState<Set<string> | null>(null), { over, spot } = useDrop({ drop: (id) => desk.edit((week) => moved(week, id, day)) });
  const entries = columnOf(desk.week, day).flatMap((entry) => { const order = desk.order(entry.id); return order ? [{ order, pinned: !!entry.pinned }] : []; }), pinned = entries.filter((one) => one.pinned), free = entries.filter((one) => !one.pinned);
  const date = dateOf(desk.weekKey, day), today = days.today(), isToday = date === today || (day === "Monday" && desk.weekKey === desk.thisWeek && ["Sunday", "Saturday"].includes(EVERY_DAY[days.weekday(today) - 1]));
  const planned = entries.reduce((sum, one) => sum + squaresOf(one.order), 0), glued = entries.reduce((sum, one) => sum + (gluedUp(one.order) ? squaresOf(one.order) : 0), 0), auto = desk.autoDays.has(day), faint = { opacity: auto ? 1 : 0.55 };
  const card = ({ order, pinned }: { order: Order; pinned: boolean }) => {
    const ticked = painting?.has(order.id);
    return <DropBeside key={order.id} id={order.id} day={dayOfOrder(desk.week, order.id) ?? day} canDrag={!gluedUp(order) && !pinned && !painting} onClick={painting ? () => { const next = new Set(painting); if (!next.delete(order.id)) next.add(order.id); setPainting(next); } : undefined}>
      {painting && <Symbol name={ticked ? "checkmark.circle" : "circle"} size={15} color={ticked ? C.accent : C.quiet} />}
      <PlanCard order={order} pinned={pinned} from={date} landed={desk.placed.has(order.id)} pinHelp={pinned ? "Unpin from this day" : "Pin to this day"} onPin={() => desk.edit((week) => pinToggled(week, order.id))} /></DropBeside>;
  };
  const edge = isToday ? hex(BLUE, 0.4) : LINE;
  return <V r={12} class="plan-day" bg={isToday ? hex(BLUE, 0.08) : hex(0x111827, 0.4)} style={{ "--edge": over ? hex(0x60a5fa, 0.7) : edge, "--thick": over ? "2px" : "1px" }} {...spot}>
    <V gap={8} pad={12} bg={isToday ? hex(BLUE, 0.13) : hex(0x111827, 0.6)} style={faint}>
      <H gap={6} align="baseline"><T size={18} weight={600} color={isToday ? hex(0xbfdbfe) : undefined} wide><span class="plan-long">{day}</span><span class="plan-short">{day.slice(0, 3)}</span></T><T size={13} weight={500} color={isToday ? hex(0x93c5fd) : C.quiet} wide>{days.label(date)}</T><Spacer />
        <Press on={auto} label={`Include ${day} in Auto-plan`} help={auto ? `Auto-plan fills ${day}. Click to leave it out.` : `Auto-plan leaves ${day} out. Click to include it.`} style={{ color: hex(0x9aa6b8, 0.7), alignSelf: "center", flex: "none" }} onClick={() => desk.toggleAuto(day)}><Tick on={auto} /></Press></H>
      <Capacity planned={planned} glued={glued} target={desk.capacity} past={date < today} today={isToday} /></V>
    <div style={{ height: 1, flex: "none", background: edge }} />
    <V gap={8} pad={8} grow scroll class="quiet-scroll" style={faint}>{loading && <GhostLines rows={3} />}{!!pinned.length && <><PinnedLabel>Pinned</PinnedLabel>{pinned.map(card)}{!!free.length && <PinnedLine />}</>}{free.map(card)}
      {!entries.length && !loading && <svg width="100%" height="110" style={{ display: "block", flex: "none" }}><rect x="1" y="1" rx="9" style={{ width: "calc(100% - 2px)", height: 108 }} fill="none" stroke={LINE} stroke-width="2" stroke-dasharray="6 5" /></svg>}</V>
    <H gap={8} h={40} justify="center" size={12} weight={600} style={{ flex: "none" }}>{painting ? <><Press style={{ color: C.muted }} onClick={() => setPainting(null)}>Cancel</Press>
      <Press class="plan-print" disabled={!painting.size || desk.printing} onClick={() => void desk.paint(day, entries.map((one) => one.order.id).filter((id) => painting.has(id))).then(() => setPainting(null))}><Symbol name="paintpalette" size={12} />Print ({painting.size})</Press></>
      : <Press class="plan-paint" help="Print a 4×6 label with the squares to paint in each color" label="Paint" disabled={!entries.some((one) => (one.order.design ?? "").trim())} onClick={() => setPainting(new Set(entries.map((one) => one.order.id)))}><Symbol name="paintpalette" size={12} />Paint</Press>}</H></V>;
}
/** Drops land above or below the card, by which half they are let go on. */
function DropBeside({ id, day, canDrag, onClick, children }: { id: string; day: string; canDrag: boolean; onClick?: () => void; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null), at = useRef(0), { over, spot } = useDrop({ drop: (dropped) => { const { top, height } = box.current!.getBoundingClientRect(); plannerDesk.edit((week) => moved(week, dropped, day, id, at.current - top > height / 2)); } });
  return <div ref={box} class={`plan-slot${over ? " over" : ""}`} {...draggable(id, canDrag)} {...spot} onDrop={(event) => { at.current = event.clientY; spot.onDrop(event); }} onClick={onClick}>{children}</div>;
}
function Capacity({ planned, glued, target, past, today }: { planned: number; glued: number; target: number; past: boolean; today: boolean }) {
  const cells = (value: number) => Math.min(CELLS, Math.round(value / Math.max(target, 1) * CELLS));
  return <V gap={6} help={past ? `${glued} squares glued. The target is ${target}.` : `${glued} squares glued, ${planned} planned. The target is ${target}.`}>
    <H gap={4} size={14.5} color={C.quiet} style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{(past || today || glued > 0) && <T weight={600} color={C.good}>{glued}</T>}{!past && <>{(today || glued > 0) && <T>/</T>}<T weight={600} color={hex(BLUE)}>{planned}</T></>}{!today && <T>/ {target}</T>}</H>
    <H gap={2} h={6} align="stretch">{Array.from({ length: CELLS }, (_, cell) => <i key={cell} style={{ flex: 1, borderRadius: 2, background: cell < cells(glued) ? hex(0x10b981) : !past && cell < cells(planned) ? hex(BLUE) : C.pillOn }} />)}</H></V>;
}

const TINTS: Partial<Record<Stage, number>> = { Packaging: 0xef4444, "At The Door": 0x84cc16, Done: 0x10b981 };
function PlanCard({ order, pinned, from, landed, pinHelp, onPin }: { order: Order; pinned: boolean; from?: string; landed?: boolean; pinHelp: string; onPin: () => void }) {
  const busy = working(order), tint = busy ? 0xf97316 : TINTS[stageOf(order) ?? "New"] ?? 0x6b7280, plain = !busy && !gluedUp(order), before = order.status ?? null;
  const save = (fields: Changes) => void board.save(order, fields).then((trouble) => { if (trouble) plannerDesk.say(trouble); });
  const move = (stage: Stage) => ({ name: stage, disabled: order.status === stage, onClick: () => save({ ...moving(order, stage), prevStatus: before }) });
  return <H gap={6} align="start" pad={[9, 7, 9, 12]} r={8} class={`plan-card${plain ? " plain" : ""}`} style={{ "--tint": hex(tint), "--ring": landed ? hex(0xf59e0b) : plain ? undefined : hex(tint, 0.3), "--thick": landed ? "2px" : "1px", background: plain ? undefined : hex(tint, 0.13) }}
    onContextMenu={contextMenu(() => menu([{ name: "Edit…", onClick: () => ordersScreen.set({ form: { order } }) }, { name: "Move to", note: true }, move("New"), move("On Deck"),
      { name: "In progress", disabled: order.status === "Wip", onClick: () => save({ status: "Wip", prevStatus: before }) }, busy && { name: "Not in progress", onClick: () => save(markingWorking(order, false)) }, move("Packaging"), move("At The Door"), move("Done")]))}>
    <V gap={6} grow align="start" {...showsFullText(order)}><OrderTitle order={order} /><OrderTags order={order} /><div class="plan-pills"><SizePill size={order.size ?? "–"} />{order.design && <DesignPill name={order.design} />}</div></V>
    <V gap={6} align="end" style={{ flex: "none" }}><Press help={pinHelp} label={pinHelp} class={pinned ? "plan-pin on" : "plan-pin"} onClick={(event) => { event.stopPropagation(); onPin(); }}><Symbol name={pinned ? "pin.fill" : "pin"} size={11.5} /></Press>
      {dueLabel(order) && <span title={`Due ${dueLabel(order)}`}><DueMark order={order} from={from} /></span>}</V></H>;
}

const SHADES = [0x064e3b, 0x047857, 0x10b981, 0x34d399];
function PastWeeks({ pick }: { pick: (key: string) => void }) {
  const desk = useModel(plannerDesk), weeks = historyOf(desk.pace, desk.thisWeek), best = Math.max(1, ...weeks.map((one) => one.perDay)), months = new Map<string, PastWeek[]>();
  for (const one of weeks) months.set(one.id.slice(0, 7), [one, ...(months.get(one.id.slice(0, 7)) ?? [])]);
  return <V h={PAST.height}><T size={14} weight={600} style={{ padding: 14 }}>Pick a week to view</T><HRule />
    <V gap={13} pad={14} grow scroll>{desk.paceLoaded === null ? <GhostLines rows={2} /> : !desk.paceLoaded ? <H gap={8} size={13} color={WARN}><T>The history couldn’t load.</T><Press style={{ textDecoration: "underline" }} onClick={() => void desk.load()}>Try again</Press></H>
      : weeks.every((one) => !one.total) && <T size={13} color={C.quiet}>No history yet.</T>}
      {[...months].map(([month, list]) => <V key={month} gap={13}><Tiny>{days.label(`${month}-01`, { month: "short", year: "numeric" })}</Tiny><H gap={6} align="stretch">{list.map((week) => <button type="button" key={week.id} class={`plan-past${week.id === desk.weekKey ? " on" : ""}`} title={`${week.perDay} squares a day over ${week.days} ${week.days === 1 ? "day" : "days"}, ${week.total} in all`} onClick={() => pick(week.id)}>
        <i style={{ background: week.perDay ? hex(SHADES[Math.min(3, Math.floor(week.perDay * 4 / best))]) : LINE }} /><T size={10.5} color={C.quiet} lines={1}>{days.label(week.id)}</T><H gap={4} align="baseline"><T size={14} weight={600}>{week.perDay}</T>{week.id === desk.thisWeek && <T size={10} weight={600} color={C.accent}>now</T>}</H></button>)}</H></V>)}</V></V>;
}
