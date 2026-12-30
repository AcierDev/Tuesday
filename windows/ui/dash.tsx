// The dashboard: its narrow strip on the left and the screen that is open.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { version } from "../package.json";
import { AskCorner } from "./ask-view.tsx";
import { board, numbers } from "./board.ts";
import { CalendarView } from "./calendar-view.tsx";
import { Button, C, covers, Ghost, H, hex, openMenu, menu, nothingOpen, placeOf, Popover, Symbol as Icon, T, useKey, V } from "./kit.tsx";
import { LabelSheet } from "./label-sheet.tsx";
import { MorningBriefing, StatsView } from "./stats-view.tsx";
import { PageShown, useModel, usePageShown } from "./model.ts";
import { openLink, page as sitePage, SAW } from "./native.ts";
import { allowed, KEPT, nav, ordersScreen, SECTIONS, type Section } from "./nav.ts";
import { OrderForm } from "./order-form.tsx";
import { HoverLayer, hoverCard, STAGE_TINT } from "./order-parts.tsx";
import { backlogSquares, STAGES, stageOf, stageShort, timeDebt, type Stage } from "./orders.ts";
import { OrdersView } from "./orders-view.tsx";
import { PeopleView } from "./people-view.tsx";
import { PlannerView } from "./planner-view.tsx";
import { PrintView, QuickPrints } from "./print-view.tsx";
import { PickupTag } from "./rail.tsx";
import { SharedView } from "./shared-view.tsx";
import { store } from "./store.ts";
import { CalculatorView, DeletedView, QuickLabelView, SetupView } from "./tools-view.tsx";

const KEEP_MS = 20 * 60_000, HOVER_OPEN_MS = 250, HOVER_CLOSE_MS = 700, NAME_MS = 150, NAME_GAP = 8, HEALTH = { good: 85, bad: 60 }, DEBT = { good: 5, fair: 15 };
const GREEN = hex(0x34d399), AMBER = hex(0xfbbf24), RED = hex(0xf87171), SLATE = hex(0x94a3b8);

/** Keeps a page ready after someone leaves it, so coming back doesn't build it again. */
export function Kept({ shown, children }: { shown: boolean; children: ComponentChildren }) {
  const outer = usePageShown();
  return <PageShown.Provider value={outer && shown}><div class="kept" hidden={!shown}>{children}</div></PageShown.Provider>;
}
const VIEWS: Record<Section, () => ComponentChildren> = {
  Orders: () => <OrdersView />, Planner: () => <PlannerView />, Calendar: () => <CalendarView />, Stats: () => <StatsView />, Shared: () => <SharedView />, Print: () => <PrintView />, "People and access": () => <PeopleView />,
  "Quick label": () => <QuickLabelView />, "Setup utility": () => <SetupView />, Calculator: () => <CalculatorView />, "Deleted orders": () => <DeletedView />, "Shipping and Etsy settings": () => <SitePage path="/settings" />,
};
/** Tells someone with an employee login whose login it is, and why the inbox isn't here. It opens by itself until they press OK once. */
function LoginTag() {
  const person = store.viewer, seen = `login-seen-${person?.id}`, [open, setOpen] = useState(() => !localStorage.getItem(seen));
  if (!person) return null;
  const close = () => { localStorage.setItem(seen, "1"); setOpen(false); };
  return <><button type="button" class="login-tag" title={`Signed in as ${person.name}`} aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}><Icon name="person" size={14} /><span>{person.name}</span></button>
    {open && <section class="login-card" aria-label="Your login"><T size={14} weight={600}>Signed in as {person.name}</T>
      <T size={13} color={C.muted}>This login shows the dashboard only. An admin can turn on Today, Inbox, Tasks and Custom orders for it in People and access.</T>
      <H gap={8}><Button small prominent onClick={() => void store.signOut()}>Switch login</Button><Button small onClick={close}>OK</Button><T size={11.5} color={C.quiet} style={{ marginLeft: "auto" }}>Version {version}</T></H></section>}</>;
}
/** `alone` is the whole app for someone without the inbox. */
export function Dashboard({ alone }: { alone?: boolean }) {
  useModel(nav, store);
  const { form, labels } = useModel(ordersScreen), current = nav.section, [ready, setReady] = useState<Section[]>([]);
  useEffect(() => {
    hoverCard.hide();
    if (!current) return;
    setReady((all) => (all.includes(current) ? all : [...all, current]));
    // Pages nobody has gone back to for a while are let go.
    const timer = setTimeout(() => setReady([current]), KEEP_MS);
    return () => clearTimeout(timer);
  }, [current]);
  // The website's number keys.
  for (const [key, section] of [["6", "Calculator"], ["7", "Print"], ["9", "Setup utility"]] as const) useKey(allowed(section) ? key : "", () => { if (nothingOpen()) nav.open(section); });
  const kept = KEPT.filter((one) => one === current || (ready.includes(one) && allowed(one)));
  return <div class="dash"><DashRail current={current} alone={alone} />
    <div class="dash-work"><div class="strip" /><div class="dash-page">
      {kept.map((one) => <Kept key={one} shown={one === current}>{VIEWS[one]()}</Kept>)}
      {current && !KEPT.includes(current) && <div class="kept" key={current}>{VIEWS[current]()}</div>}
      {!current && <T center color={C.muted} style={{ margin: "auto" }}>Ask an admin to turn on a page for you.</T>}
    </div><HoverLayer /><AskCorner /></div>
    {form && <OrderForm key={form.order?.id ?? "new"} draft={form} onClose={() => ordersScreen.set({ form: null })} />}
    {labels && <LabelSheet key={labels.id} order={labels} onClose={() => ordersScreen.set({ labels: null })} />}
    {(current === "Orders" || current === "Planner") && <MorningBriefing />}
  </div>;
}

/** Windows draws the page over this box, so the box is measured whenever it moves, and the page steps aside for menus and sheets. */
function SitePage({ path }: { path: string }) {
  const frame = useRef<HTMLDivElement>(null), shown = usePageShown(), { count } = useModel(covers), visible = shown && !count;
  useEffect(() => {
    if (!visible) return;
    const place = () => { if (frame.current) void sitePage.show(path, frame.current.getBoundingClientRect()); }, watch = new ResizeObserver(place);
    watch.observe(frame.current!);
    return () => { watch.disconnect(); void sitePage.hide(); };
  }, [path, visible]);
  return <div ref={frame} class="grow" />;
}

const Divider = () => <div class="dash-divider" />;
function Sparkline({ values, tint }: { values: number[]; tint: string }) {
  const W = 44, TALL = 11, low = Math.min(...values), high = Math.max(...values);
  const points = values.map((value, at) => `${at / (values.length - 1) * W},${high > low ? TALL - TALL * (value - low) / (high - low) : TALL / 2}`).join(" ");
  return <svg width={W} height={TALL} style={{ opacity: 0.7, marginTop: 2, overflow: "visible" }}><polyline points={points} fill="none" stroke={tint} stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" /></svg>;
}
function Metric({ name, value, unit, tint, line = [], waiting, path, help }: { name: string; value: string; unit: string; tint: string; line?: number[]; waiting?: boolean; path: string; help: string }) {
  return <button type="button" class="metric glass" title={help} style={{ color: tint }} onClick={() => nav.open("Stats", { path })}><small>{name}</small>{waiting ? <span class="shimmer" style={{ padding: "5px 0" }}><Ghost w={28} /></span> : <b>{value || "—"}</b>}<em>{unit}</em>{line.length > 1 && <Sparkline values={line} tint={tint} />}</button>;
}
function Metrics() {
  useModel(board, numbers);
  const debt = timeDebt(board.orders), backlog = backlogSquares(board.orders), { health, forecast, glued, gluedOrders, debtLine, backlogLine } = numbers, plural = (count: number) => (count === 1 ? "" : "s");
  return <><Metric name="Health" value={health === null ? "" : String(health)} unit="/100" tint={health === null ? SLATE : health >= HEALTH.good ? GREEN : health < HEALTH.bad ? RED : AMBER} line={debtLine.map((one) => -one)} waiting={health === null} path="/stats/health" help={health === null ? "Health score is loading" : `Health score: ${health}/100. Click for the breakdown.`} />
    <Metric name="Time Debt" value={debt > 0 ? `−${debt}` : "0"} unit="days" tint={debt <= DEBT.good ? GREEN : debt <= DEBT.fair ? AMBER : RED} line={debtLine} path="/stats/debt" help={`Total overdue debt: ${debt} day${plural(debt)}. Click for details.`} />
    <Metric name="Backlog" value={backlog < 1000 ? String(backlog) : `${(backlog / 1000).toFixed(1)}k`} unit="squares" tint={backlog > 0 ? hex(0x38bdf8) : SLATE} line={backlogLine} path="/stats/backlog" help={`Backlog: about ${backlog.toLocaleString("en-US")} squares across New, On Deck and WIP. Click for details.`} />
    <Metric name="Forecast" value={forecast ? forecast.toLocaleString("en-US") : ""} unit="sq/day" tint={forecast ? hex(0xa78bfa) : SLATE} waiting={forecast === null} path="/stats/glued" help={forecast === null ? "Forecast is loading" : `Glue pace: ${forecast.toLocaleString("en-US")} squares per working day, over the last 30 days with recent days counted double. Set once a day.`} />
    <Metric name="Glued" value={glued ? glued.toLocaleString("en-US") : ""} unit="today" tint={glued ? GREEN : SLATE} waiting={glued === null} path="/stats/glued" help={glued === null ? "Glued today is loading" : `Glued today: ${glued.toLocaleString("en-US")} square${plural(glued)} across ${gluedOrders} order${plural(gluedOrders)}`} /></>;
}
/** The name of the icon under the pointer. Pages Windows draws would cover it, so there the button's own tip shows the name. */
function useNames(on: boolean) {
  const [name, setName] = useState<{ text: string; x: number; y: number } | null>(null), timer = useRef(0), open = useRef(false);
  open.current = !!name;
  const show = (button?: HTMLElement | null) => {
    clearTimeout(timer.current);
    if (!on || !button) return setName(null);
    const { right, top, height } = button.getBoundingClientRect(), next = { text: button.dataset.name!, x: right + NAME_GAP, y: top + height / 2 };
    if (open.current) setName(next); else timer.current = window.setTimeout(() => setName(next), NAME_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return { tag: on && name && <span class="name-tag" aria-hidden="true" style={{ left: name.x, top: name.y }}>{name.text}</span>, watch: { onMouseOver: (event: MouseEvent) => show((event.target as Element).closest<HTMLElement>("[data-name]")), onMouseLeave: () => show(), onMouseDown: () => show(), onWheel: () => show() } };
}
function DashRail({ current, alone }: { current: Section | null; alone?: boolean }) {
  useModel(board, store);
  const [quick, setQuick] = useState<DOMRect | null>(null), turning = useRef(0), counts = (stage: Stage) => board.orders.filter((order) => stageOf(order) === stage).length;
  /** The menu waits a little before it closes, so the pointer can cross over to it. */
  const hover = (at: DOMRect | null, wait: number) => { clearTimeout(turning.current); turning.current = window.setTimeout(() => setQuick(at), wait); };
  const drawn = !!current && !!SECTIONS[current].site, names = useNames(!drawn), named = (label: string) => (drawn ? { title: label } : { "data-name": label });
  const tool = (icon: string, label: string, on: boolean, onClick: (event: MouseEvent) => void, more = {}) => <button type="button" key={label} class={`dash-tool${on ? " on" : ""}`} {...(label === "Print" ? {} : named(label))} aria-label={label} onClick={onClick} {...more}><Icon name={icon} size={16} /></button>;
  const settings = () => menu([{ name: `${store.viewer?.name ?? ""} · ${store.isAdmin ? "Admin" : "Employee"} · ${version}`, note: true }, store.isAdmin && { name: "People and access", onClick: () => nav.open("People and access") }, allowed("Deleted orders") && { name: "Deleted orders", onClick: () => nav.open("Deleted orders") },
    allowed("Shipping and Etsy settings") && { name: "Shipping and Etsy settings", onClick: () => nav.open("Shipping and Etsy settings") }, "-",
    ...(current && SECTIONS[current].site ? [{ name: "Back", onClick: () => void sitePage.back() }, { name: "Reload this page", onClick: () => void sitePage.reload() }] : [{ name: "Check for changes", onClick: () => { board.refresh(); void board.refreshShipping(); } }]),
    "-", { name: "Sign out", onClick: () => void store.signOut() }]);
  return <aside class="dash-rail" {...names.watch}>{names.tag}<div class="strip" /><V align="center" gap={6} pad={[9, 0, 9, 0]} grow scroll class="quiet-scroll">
    {allowed("Stats") && <><Metrics /><Divider /></>}
    {(["Calendar", "Shared"] as const).filter(allowed).map((one) => <button type="button" key={one} class={`dash-link${one === current ? " on" : ""}`} {...named(one)} aria-label={one} onClick={() => nav.open(one)}><Icon name={SECTIONS[one].icon} size={16} /></button>)}<Divider />
    {allowed("Orders") && <>{STAGES.filter((stage) => stage !== "Done").map((stage) => <button type="button" key={stage} class="counter glass" title={`Go to ${stage}`} style={{ color: STAGE_TINT[stage] }} onClick={() => { nav.open("Orders"); ordersScreen.jump(stage); }}><b>{counts(stage)}</b><small>{stageShort(stage)}</small></button>)}<Divider /></>}
    {(["Print", "Quick label", "Setup utility", "Calculator"] as const).filter(allowed).map((one) => tool(SECTIONS[one].icon, one, one === current, () => { clearTimeout(turning.current); setQuick(null); nav.open(one); },
      one === "Print" ? { onMouseEnter: (event: MouseEvent) => hover(placeOf(event), HOVER_OPEN_MS), onMouseLeave: () => hover(null, HOVER_CLOSE_MS) } : {}))}
    {allowed("Setup utility") && tool("gearshape.circle", "Table saw dashboard", false, () => openLink(SAW))}
    {tool("gearshape", "Settings", ["People and access", "Deleted orders", "Shipping and Etsy settings"].includes(current ?? ""), (event) => openMenu(event, settings(), "trailing"))}
  </V>
    {alone && <><LoginTag /><div style={{ padding: "8px 4px" }}><PickupTag narrow /></div></>}
    {quick && <Popover hovering at={quick} edge="trailing" onClose={() => setQuick(null)} onMouseEnter={() => clearTimeout(turning.current)} onMouseLeave={() => hover(null, HOVER_CLOSE_MS)}><QuickPrints onClose={() => setQuick(null)} /></Popover>}
  </aside>;
}
