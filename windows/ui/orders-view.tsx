// The Orders board (OrdersView.swift): five sections of orders, opened at the bottom where the most urgent work is.
import { memo } from "preact/compat";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { AskIcons } from "./ask-view.tsx";
import { askDesk } from "./ask.ts";
import { plannedOn, plannerDesk } from "./planner.ts";
import { CalendarPill } from "./planner-view.tsx";
import { board, isNewLabel, type LabelCount } from "./board.ts";
import { unreadBoxes } from "./boxes.ts";
import { days, format } from "./days.ts";
import { C, Confirm, contextMenu, draggable, Field, Ghost, H, hex, openMenu, PageTitle, PillButton, PillSwitch, placeOf, Popover, Press, Symbol as Icon, T, useDrop, useKey, V, Button, menu, type MenuItem } from "./kit.tsx";
import { BoxSheet } from "./label-sheet.tsx";
import { useModel, usePageShown } from "./model.ts";
import { allowed, nav, ordersScreen } from "./nav.ts";
import { DesignPill, designBlend, DueMark, hoverCard, OrderPhoto, OrderTags, OrderTitle, showsFullText, SizePill, STAGE_TINT } from "./order-parts.tsx";
import { artwork, badge, clean, customer, DESIGNS, dueKey, dueLabel, dueOn, inStage, markingWorking, matches, moving, parcelLabel, parcelMoving, parcelStatus, pausing, resuming, sharedNames, SIZES, STAGES, stageOf, TYPES, typeIncludes, working, type Changes, type Order, type Parcel, type Stage } from "./orders.ts";
import { store } from "./store.ts";

const SEARCH_MS = 350, JUMP_MS = 80, TOAST_MS = 8_000;
/** Below this, names have no room beside each other's columns. */
const ONE_COLUMN = 1120;
/** Widths where the header changes its arrangement. */
const HEADER = { oneRow: 1490, twoRows: 1045, noCalendar: 880 };
/** Keeps the last row clear of the Ask Dashboard button. */
const ASK_ROOM = 80, PAGE_PAD = 24, NEW_LABEL_HOURS = 12;
const NONE: ReadonlySet<string> = new Set();
type Change = (order: Order, fields: Changes, undo?: string) => void;
const change: Change = (order, fields, undo) => void board.save(order, fields, undo);

export function OrdersView() {
  useModel(board, ordersScreen, store); useModel(askDesk, plannerDesk);
  const screen = ordersScreen, page = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), find = useRef<HTMLInputElement>(null), [width, setWidth] = useState(0), shown = usePageShown(), first = useRef(screen.find);
  useLayoutEffect(() => {
    const measure = () => { if (page.current?.clientWidth) setWidth(page.current.clientWidth); }, watch = new ResizeObserver(measure);
    measure(); watch.observe(page.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { const timer = setTimeout(() => board.loadDone({ search: screen.search.trim() }), SEARCH_MS); return () => clearTimeout(timer); }, [screen.search]);
  useEffect(() => { if (screen.find !== first.current) { first.current = screen.find; find.current?.focus(); } }, [screen.find, shown]);
  const section = (stage: Stage) => list.current?.querySelector(`[data-stage="${stage}"]`);
  useEffect(() => {
    const { target } = screen;
    if (!target || !shown) return;
    const timer = setTimeout(() => { const goal = section(target);
      goal?.scrollIntoView({ block: "start", behavior: "smooth" });
      // Rows passed on the way get their real height, which moves the goal a little.
      list.current?.addEventListener("scrollend", () => goal?.scrollIntoView({ block: "start" }), { once: true }); screen.set({ target: null }); }, JUMP_MS);
    return () => clearTimeout(timer);
  }, [screen.target, shown]);
  const empty = !board.orders.length;
  useEffect(() => {
    if (empty || !shown || screen.opened || screen.target) return;
    const timer = setTimeout(() => { screen.opened = true; const goal = section("Done"), land = () => goal?.scrollIntoView({ block: "end" }); land(); requestAnimationFrame(land); }, JUMP_MS);
    return () => clearTimeout(timer);
  }, [empty, shown]);
  const removing = screen.removing, asks = store.can("ask");
  return <V box={page} grow style={{ position: "relative" }}>{width > 0 && <><Tools width={width} find={find} />
    <div class="grow scroll" ref={list} style={{ padding: `${PAGE_PAD}px 10px ${asks ? ASK_ROOM : PAGE_PAD}px` }}>
      {empty && board.state === "loading" ? <OrdersGhost wide={width > ONE_COLUMN} /> : empty && board.state === "failed" ? <Offline /> : <Stages wide={width > ONE_COLUMN} />}</div></>}
    <Toast />
    {screen.boxes && <BoxSheet onClose={() => screen.set({ boxes: false })} />}
    {removing && <Confirm title="Delete this order?" text={`${customer(removing)} · ${artwork(removing)}\nIt moves to Deleted orders, where it can be restored.`} action="Delete" danger onYes={() => change(removing, { deleted: true }, `Deleted ${customer(removing)}`)} onClose={() => screen.set({ removing: null })} />}</V>;
}

/** On Request Boxes while there is a result nobody has opened. */
function BoxDot() { const { ids } = useModel(unreadBoxes); return ids.size ? <i role="img" aria-label="New box plan" style={{ position: "absolute", top: 0, right: 0, width: 10, height: 10, borderRadius: "50%", background: hex(0x34d399) }} /> : null; }
function Tools({ width, find }: { width: number; find: preact.RefObject<HTMLInputElement> }) {
  const screen = ordersScreen;
  const heading = <H gap={11}><PageTitle>Order Management</PageTitle>{allowed("Planner") && <PillSwitch options={[{ value: "Orders", name: "Orders" }, { value: "Planner", name: "Planner" }] as const} selected="Orders" pick={(one) => nav.open(one)} />}
    {width >= HEADER.twoRows && allowed("Calendar") && <CalendarPill />}</H>;
  const types = <PillSwitch options={TYPES.map((type) => ({ value: type, name: type, count: badge(board.orders, type) }))} selected={screen.type} pick={(type) => screen.set({ type })} />;
  const buttons = <H gap={8} style={{ flex: "none" }}><label class="ov-search"><Icon name="magnifyingglass" size={13} /><input ref={find} placeholder="Search orders..." aria-label="Search orders" autocomplete="off" spellcheck={false} value={screen.search} onInput={(event) => screen.set({ search: event.currentTarget.value })} />
      {screen.search && <Press help="Clear search" style={{ color: C.muted }} onClick={() => screen.set({ search: "" })}><Icon name="xmark.circle" size={13} /></Press>}</label>
    {store.can("request-boxes") && <span style={{ position: "relative", display: "inline-flex" }}><PillButton name="Request Boxes" icon="shippingbox" onClick={() => screen.set({ boxes: true })} /><BoxDot /></span>}
    <PillButton name="New Order" icon="plus" primary disabled={board.state === "loading"} onClick={() => screen.set({ form: {} })} /></H>;
  return <V gap={10} pad={[11, 20]} align="center" bg={C.header} style={{ flex: "none", boxShadow: `inset 0 -1px ${hex(0x1f2937)}` }}>
    {width >= HEADER.oneRow ? <H gap={14} w="100%" justify="space-between">{heading}{types}{buttons}</H> : width >= HEADER.noCalendar ? <><H gap={14} w="100%" justify="space-between">{heading}{buttons}</H>{types}</> : <><H w="100%">{heading}</H><H w="100%">{buttons}</H>{types}</>}</V>;
}

const Rule = ({ stage }: { stage: Stage }) => <div class="ov-rule" style={{ "--tint": STAGE_TINT[stage] }} />;
function Stages({ wide }: { wide: boolean }) {
  const { search, type, closed } = ordersScreen, { orders, done, parcels } = board, today = days.today();
  const repeated = useMemo(() => sharedNames(orders), [orders]), onWay = useMemo(() => new Set(Object.keys(parcels).filter((id) => parcelMoving(parcels[id]))), [parcels]);
  const asks = askDesk.allowed, planned = useMemo(() => [today, days.shift(today, 1)].map((day) => plannedOn(plannerDesk.weeks ?? [], day)), [plannerDesk.weeks, today]);
  const matching = orders.filter((order) => typeIncludes(type, order) && matches(order, search));
  const section = (stage: Stage) => {
    const last = stage === "Done", list = last ? inStage((done ?? []).filter((order) => typeIncludes(type, order)), "Done", onWay) : inStage(matching, stage);
    // A search opens the sections that have matches. The smaller order types also open New.
    const narrowed = !!search || (stage === "New" && type !== "All" && type !== "Geometric"), open = !closed.has(stage) || (narrowed && !!list.length);
    return <StageCard stage={stage} orders={list} open={open} loading={last && !done} more={last && board.moreDone} moving={onWay.size} today={last ? NONE : planned[0]} tomorrow={last ? NONE : planned[1]} repeated={repeated} counts={board.labelCounts} labeled={board.labeled} parcels={parcels}
      flagged={last ? NONE : askDesk.flagged} chatted={last ? NONE : askDesk.chatted} asks={asks && !last} />;
  };
  return <V gap={20}>{section("New")}<Rule stage="New" />
    {wide ? <H gap={16} align="start"><div class="grow">{section("On Deck")}</div><V gap={20} grow>{section("Packaging")}{section("At The Door")}</V></H> : <>{section("On Deck")}{section("Packaging")}{section("At The Door")}</>}
    <Rule stage="Done" />{section("Done")}</V>;
}

type CardProps = { stage: Stage; orders: Order[]; open: boolean; loading: boolean; more: boolean; moving: number; today: ReadonlySet<string>; tomorrow: ReadonlySet<string>; repeated: ReadonlySet<string>; counts: Record<string, LabelCount>; labeled: ReadonlySet<string>; parcels: Record<string, Parcel[]>; flagged: ReadonlySet<string>; chatted: ReadonlySet<string>; asks: boolean };
const sameCard = (a: CardProps, b: CardProps) => (Object.keys(a) as (keyof CardProps)[]).every((key) => (key === "orders" ? a.orders.length === b.orders.length && a.orders.every((order, at) => order === b.orders[at]) : a[key] === b[key]));
function drop(id: string, stage: Stage) {
  const order = board.order(id);
  if (order && stageOf(order) !== stage) change(order, moving(order, stage), `Moved ${customer(order)} to ${stage}`);
}
const StageCard = memo(function StageCard({ stage, orders, open, loading, more, moving: onWay, today, tomorrow, repeated, counts, labeled, parcels, flagged, chatted, asks }: CardProps) {
  const { over, spot } = useDrop({ drop: (id) => drop(id, stage) }), tint = STAGE_TINT[stage], done = stage === "Done";
  const toggle = () => { const closed = new Set(ordersScreen.closed); if (open) closed.add(stage); else closed.delete(stage); ordersScreen.set({ closed }); };
  return <V gap={8} data-stage={stage} {...spot} style={{ minWidth: 0 }}>
    <div style={{ padding: open ? "0 14px" : "0 8px" }}><button type="button" class={`glass ov-head${over && !open ? " target" : ""}`} aria-expanded={open} onClick={toggle}>
      <T size={18} weight={600} color={tint} wide>{stage}</T>{!open && !done && <T size={15} color={`color-mix(in srgb, ${tint} 70%, transparent)`}>(<b style={{ color: "#fff" }}>{orders.length}</b> hidden)</T>}
      {done && onWay > 0 && <T size={15} color={hex(0x3b82f6)}>({onWay} in transit)</T>}<span class="spacer" /><Icon name="chevron.down" size={13} weight={2.4} color={tint} class="ov-chevron" style={{ transform: open ? "rotate(180deg)" : "none" }} /></button></div>
    {open && (loading ? <div style={{ paddingLeft: 8 }}><GhostRows rows={3} /></div> : !orders.length ? <T size={14} italic color={C.quiet} style={{ padding: "10px 16px" }}>No items in this section.</T>
      : <div class={`ov-table${over ? " target" : ""}`} style={{ "--tint": tint }}><div>
        {orders.map((order, at) => <OrderRow key={order.id} order={order} even={at % 2 === 0} hasLabel={labeled.has(order.id)} repeated={repeated.has(order.id)} parcel={parcelStatus(parcels[order.id] ?? [])} carrier={parcels[order.id]?.at(-1)?.carrier ?? ""} count={counts[order.id]}
          plan={today.has(order.id) ? "TODAY" : tomorrow.has(order.id) ? "TOMORROW" : undefined} issue={asks && flagged.has(order.id)} chat={asks && (chatted.has(order.id) || order.tags?.hasCustomerMessage === true)} asks={asks} />)}
        {more && <More key={orders.length} tint={tint} />}</div></div>)}</V>;
}, sameCard);
/** Loads the next page of finished orders as soon as it comes into view. */
function More({ tint }: { tint: string }) {
  const button = useRef<HTMLButtonElement>(null), load = () => board.loadDone({ more: true });
  useEffect(() => { const watch = new IntersectionObserver((seen) => { if (seen.some((one) => one.isIntersecting)) load(); }); watch.observe(button.current!); return () => watch.disconnect(); }, []);
  return <button type="button" ref={button} class="ov-more" style={{ color: tint }} onClick={load}>Show older orders</button>;
}

type RowProps = { order: Order; even: boolean; hasLabel: boolean; repeated: boolean; parcel: string | null; carrier: string; count?: LabelCount; plan?: string; issue: boolean; chat: boolean; asks: boolean };
const pause = (order: Order) => change(order, order.onHold ? resuming(order) : pausing(order), `${order.onHold ? "Resumed" : "Paused"} ${customer(order)}`);
const actionsFor = (order: Order): MenuItem[] => {
  const done = stageOf(order) === "Done", review = order.etsyImportReview;
  return menu([{ name: "Edit…", onClick: () => ordersScreen.set({ form: { order } }) }, { name: "Shipping labels…", onClick: () => ordersScreen.set({ labels: order }) },
    { name: "Move to", items: STAGES.filter((stage) => stage !== stageOf(order)).map((stage) => ({ name: stage, onClick: () => change(order, moving(order, stage), `Moved ${customer(order)} to ${stage}`) })) },
    !done && { name: working(order) ? "Remove “In progress”" : "Mark as in progress", onClick: () => change(order, markingWorking(order, !working(order))) },
    !done && !!dueKey(order) && { name: order.onHold ? "Resume due date" : "Pause due date", onClick: () => pause(order) },
    typeof review === "boolean" && { name: review ? "Mark Etsy import checked" : "Check Etsy import again", onClick: () => void board.review(order, !review) },
    order.design !== undefined && order.size !== undefined && store.can("tools") && { name: "Setup utility", onClick: () => nav.open("Setup utility", { query: { design: order.design!, size: order.size! } }) },
    "-", { name: "Delete…", danger: true, onClick: () => ordersScreen.set({ removing: order }) }]);
};
/** Keeps a press on part of a row from opening the whole order. */
const only = (run: (event: MouseEvent) => void) => (event: MouseEvent) => { event.stopPropagation(); hoverCard.hide(); run(event); };
const OrderRow = memo(function OrderRow({ order, even, hasLabel, repeated, parcel, carrier, count, plan, issue, chat, asks }: RowProps) {
  const [typed, setTyped] = useState<string | null>(null), done = stageOf(order) === "Done", name = customer(order), actions = () => actionsFor(order);
  const rename = () => { if (typed === null) return; const next = typed.trim(); setTyped(null); if (next && next !== order.customerName) change(order, { customerName: next }); };
  return <div class="ov-row" role="group" tabIndex={0} aria-label={`${name}, ${artwork(order)}`} style={{ "--shade": working(order) ? hex(0x1a0e0d) : hex(even ? 0x1f2937 : 0x141b28) }} {...draggable(order.id, typed === null)} onDragEnter={() => hoverCard.hide()} onContextMenu={contextMenu(actions)}
    onClick={() => ordersScreen.set({ form: { order } })} onKeyDown={(event) => { if (event.key === "Enter" && event.target === event.currentTarget) { event.preventDefault(); ordersScreen.set({ form: { order } }); } }}>
    <ShippingButton order={order} done={done} hasLabel={hasLabel} parcel={parcel} carrier={carrier} count={count} />{!done && <DueBadge order={order} />}<OrderPhoto order={order} />
    <V gap={5} class="ov-name" {...showsFullText(order)}>{typed !== null
      ? <input class="field" aria-label="Customer name" autofocus value={typed} ref={(box) => { if (box && document.activeElement !== box) box.focus(); }} onClick={(event) => event.stopPropagation()} onInput={(event) => setTyped(event.currentTarget.value)} onBlur={rename} onKeyDown={(event) => { if (event.key === "Enter") rename(); if (event.key === "Escape") { event.stopPropagation(); setTyped(null); } }} />
      : <span class="ov-title" onClick={only(() => setTyped(order.customerName ?? ""))}><OrderTitle order={order} /></span>}<OrderTags order={order} plan={plan} /></V>
    {repeated && <span title="Multiple orders with this customer name" role="img" aria-label="Multiple orders with this customer name" style={{ color: hex(0xfbbf24) }}><Icon name="person.2.fill" size={11} /></span>}
    <Choice order={order} kind="design" /><Choice order={order} kind="size" />{asks && <AskIcons order={order} issue={issue} chat={chat} />}
    <button type="button" class="ov-dots" title={`More for ${name}`} aria-label={`More for ${name}`} onClick={only((event) => openMenu(event, actions()))}><Icon name="ellipsis" size={13} weight={3} style={{ transform: "rotate(90deg)" }} /></button></div>;
});

const YELLOW = hex(0xeab308), BLUE = hex(0x3b82f6), RED = hex(0xef4444);
function shippingLook(order: Order, done: boolean, hasLabel: boolean, parcel: string | null): [icon: string, tint: string, help: string] {
  switch (done ? parcel : null) {
    case "delivered": return ["checkmark.circle", hex(0x22c55e), "Delivered"];
    case "in_transit": case "out_for_delivery": case "available_for_pickup": return ["truck.box", BLUE, parcelLabel(parcel)];
    case "return_to_sender": return ["arrow.left.arrow.right", RED, "Return to sender"];
    case "failure": case "error": case "cancelled": return ["exclamationmark.circle", RED, parcelLabel(parcel)];
    default: return !hasLabel ? ["barcode", hex(0xa1a1aa), "No label yet"] : done || stageOf(order) === "At The Door" ? ["shippingbox", YELLOW, "Waiting for pickup"] : ["barcode", YELLOW, "Has a label"];
  }
}
function ShippingButton({ order, done, hasLabel, parcel, carrier, count }: { order: Order; done: boolean; hasLabel: boolean; parcel: string | null; carrier: string; count?: LabelCount }) {
  const [icon, tint, help] = shippingLook(order, done, hasLabel, parcel), fresh = isNewLabel(count), name = carrier.toLowerCase();
  const more = [carrier, count && `${count.unused ?? 0} unused · ${count.total} total`, fresh && `Label added in the last ${NEW_LABEL_HOURS} hours`].filter(Boolean);
  return <button type="button" class="ov-ship" title={[help, ...more].join("\n")} aria-label={`Shipping labels, ${help}`} onClick={only(() => ordersScreen.set({ labels: order }))}><span style={{ color: tint }}><Icon name={icon} size={14.5} /></span>
    {hasLabel && name.includes("fedex") ? <b><span style={{ color: hex(0xa78bfa) }}>Fed</span><span style={{ color: hex(0xfb923c) }}>Ex</span></b> : hasLabel && name.includes("ups") && <b style={{ color: hex(0xfbbf24) }}>UPS</b>}{fresh && <em>NEW</em>}</button>;
}

function Choice({ order, kind }: { order: Order; kind: "design" | "size" }) {
  const value = order[kind] ?? "", design = kind === "design", [at, setAt] = useState<DOMRect | null>(null);
  return <span class={design ? "ov-design" : "ov-size"} onClick={(event) => event.stopPropagation()}><button type="button" title={design ? "Change the design" : "Change the size"} aria-label={`${design ? "Design" : "Size"}, ${value}`} onClick={only((event) => setAt(placeOf(event)))}>
      {!value ? <T size={12} weight={500} color={C.quiet}>Set {kind}</T> : design ? <DesignPill name={value} lines={2} /> : <SizePill size={value} />}</button>
    {at && <Popover at={at} bg={hex(0x111827)} onClose={() => setAt(null)}><ChoicePanel design={design} current={value} pick={(next) => { setAt(null); if (next !== value) change(order, { [kind]: next }); }} /></Popover>}</span>;
}
/** Every design or size as pills, with a box for a custom one. */
function ChoicePanel({ design, current, pick }: { design: boolean; current: string; pick: (value: string) => void }) {
  const [typed, setTyped] = useState(""), low = typed.toLowerCase(), options = (design ? DESIGNS : SIZES).filter((one) => one.toLowerCase().includes(low)), exact = options.find((one) => one.toLowerCase() === low), custom = clean(typed);
  return <V gap={11} pad={13} w={340}><Field label={design ? "Search or type a custom design" : "Search or type a custom size"} focus value={typed} onInput={setTyped} onEnter={() => { const value = exact ?? custom; if (value) pick(value); }} />
    <div style={{ display: "grid", gap: 6, gridTemplateColumns: `repeat(auto-fill, minmax(${design ? 150 : 88}px, 1fr))` }}>{options.map((one) => <span key={one}><button type="button" class={`ov-option${one === current ? " on" : ""}`} style={{ width: design ? "100%" : undefined }} aria-pressed={one === current} onClick={() => pick(one)}>
      {design ? <span class="ov-swatch" style={{ background: designBlend(one) }}>{one}</span> : <SizePill size={one} />}</button></span>)}</div>
    {custom && !options.some((one) => one.toLowerCase() === custom.toLowerCase()) && <span><Button onClick={() => pick(custom)}>Use “{custom}”</Button></span>}</V>;
}
function DueBadge({ order }: { order: Order }) {
  const [at, setAt] = useState<DOMRect | null>(null), label = dueLabel(order), text = label ? `Due ${label}` : "No due date", save = (run: () => void) => { setAt(null); run(); };
  return <span onClick={(event) => event.stopPropagation()}><button type="button" class="ov-due" title={text + (label && order.onHold ? ". Paused." : "")} aria-label={text} onClick={only((event) => setAt(placeOf(event)))}><DueMark order={order} /></button>
    {at && <Popover at={at} bg={hex(0x111827)} onClose={() => setAt(null)}><V gap={9} pad={13} align="start"><T size={16} weight={500}>{text}</T>
      <MonthPicker day={dueKey(order)} pick={(day) => save(() => { if (day !== dueKey(order)) change(order, dueOn(order, day)); })} />
      {dueKey(order) && <Button onClick={() => save(() => pause(order))}><Icon name={order.onHold ? "play.fill" : "pause.fill"} size={11} style={{ display: "inline", marginRight: 6, verticalAlign: -1 }} />{order.onHold ? "Resume due date" : "Pause due date"}</Button>}</V></Popover>}</span>;
}
/** A month to pick a day from, as in the Mac's date panel. */
function MonthPicker({ day, pick }: { day: string; pick: (day: string) => void }) {
  const today = days.today(), [month, setMonth] = useState((day || today).slice(0, 7)), first = `${month}-01`, start = days.shift(first, 1 - days.weekday(first)), WEEK = 7, SHOWN = 42, LATER = 32;
  const turn = (by: number) => setMonth(days.shift(first, by < 0 ? -1 : LATER).slice(0, 7));
  return <V gap={6} class="ov-month"><H gap={4}><T size={13} weight={700}>{days.label(first, { month: "short", year: "numeric" })}</T><span class="spacer" />
      <button type="button" aria-label="Previous month" onClick={() => turn(-1)}><Icon name="chevron.left" size={11} /></button><button type="button" aria-label="This month" onClick={() => setMonth(today.slice(0, 7))}><i /></button><button type="button" aria-label="Next month" onClick={() => turn(1)}><Icon name="chevron.right" size={11} /></button></H>
    <div class="ov-days">{Array.from({ length: WEEK }, (_, at) => <small key={at}>{format({ weekday: "short" }, "UTC").format(new Date(`${days.shift(start, at)}T00:00Z`)).slice(0, 2)}</small>)}
      {Array.from({ length: SHOWN }, (_, at) => days.shift(start, at)).map((one) => <button type="button" key={one} aria-label={days.label(one, { month: "long", day: "numeric", year: "numeric" })} aria-pressed={one === day} class={`${one === day ? "on" : ""}${one === today ? " ov-now" : ""}${one.startsWith(month) ? "" : " out"}`} onClick={() => pick(one)}>{Number(one.slice(8))}</button>)}</div></V>;
}

const Pill = ({ children }: { children: ComponentChildren }) => <H gap={12} class="ov-toast" role="status">{children}</H>;
function Toast() {
  useModel(board);
  const { notice, undo } = board;
  return notice ? <Pill><T color={C.amber}>{notice}</T><Press style={{ color: C.accent }} onClick={() => { board.notice = ""; board.changed(); }}>OK</Press></Pill> : undo ? <UndoToast key={`${undo.order.id}${undo.text}`} /> : null;
}
function UndoToast() {
  const last = board.undo;
  useKey("ctrl+z", () => board.takeBack());
  useEffect(() => { const timer = setTimeout(() => { if (board.undo === last) { board.undo = null; board.changed(); } }, TOAST_MS); return () => clearTimeout(timer); }, [last]);
  return last && <Pill><T>{last.text}</T><Press style={{ color: C.accent }} onClick={() => board.takeBack()}>Undo</Press></Pill>;
}
const Offline = () => <V gap={11} align="center" pad={[90, 0, 0, 0]}><Icon name="wifi.slash" size={26} color={C.amber} /><T size={17} weight={600}>Orders couldn’t load</T><Button onClick={() => board.refresh()}>Try again</Button></V>;

const ROW = 68;
const GhostRows = ({ rows }: { rows: number }) => <V gap={1} class="shimmer" r={16} style={{ overflow: "hidden" }} aria-label="Loading">{Array.from({ length: rows }, (_, row) => <H key={row} gap={10} h={ROW} pad={[0, 0, 0, 14]} bg={hex(row % 2 ? 0x141b28 : 0x1f2937)}>
  <Ghost w={20} h={14} r={3} /><Ghost w={28} h={22} r={9} /><Ghost w={row % 2 ? 94 : 120} h={13} /><span class="spacer" /><Ghost w={row % 2 ? 98 : 76} h={22} r={10} /><Ghost w={66} h={22} r={10} /><span style={{ width: 6 }} /></H>)}</V>;
function OrdersGhost({ wide }: { wide: boolean }) {
  const card = (stage: Stage, rows: number) => <V gap={8} style={{ minWidth: 0 }}><div style={{ padding: rows ? "0 14px" : "0 8px" }}><div class="glass ov-head"><T size={18} weight={600} color={STAGE_TINT[stage]} style={{ opacity: 0.7 }}>{stage}</T></div></div>{rows > 0 && <GhostRows rows={rows} />}</V>;
  const later = <V gap={20} grow={wide}>{card("Packaging", 2)}{card("At The Door", 1)}</V>;
  return <V gap={20}>{card("New", 0)}{wide ? <H gap={16} align="start"><div class="grow">{card("On Deck", 6)}</div>{later}</H> : <>{card("On Deck", 6)}{later}</>}{card("Done", 0)}</V>;
}
