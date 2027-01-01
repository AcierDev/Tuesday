// Today: what needs an answer, what ships and what is left to do. The Mac app's TodayView.
import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { board } from "./board.ts";
import { days } from "./days.ts";
import { HoldNotice, Identity, ink, shortDate, SourceMark, StateChip, stateLabel, UrgentChip } from "./inbox-parts.tsx";
import { SendingStrip } from "./inbox-view.tsx";
import { ActionButton, C, fade, GhostLines, H, hex, HRule, PillButton, placeOf, Press, Spacer, Spinner, Symbol as Icon, T, V } from "./kit.tsx";
import { mac } from "./mac-data.ts";
import { useModel } from "./model.ts";
import { openLink } from "./native.ts";
import { nav } from "./nav.ts";
import { OrderPhoto } from "./order-parts.tsx";
import { customer, dueKey, dueLabel, dueOrders, messageDesign, type Order } from "./orders.ts";
import { MessageOrderLine } from "./reading-pane.tsx";
import { holdOf, inbox, oneLine, snippet, stateOf } from "./shelves.ts";
import { store, type Thread } from "./store.ts";
import { Bold, TaskEditor, useNow } from "./tasks-view.tsx";
import type { DeskCommand, Task } from "./desk-types.ts";

const TEAL = hex(0x62e3bf), AMBER = hex(0xffbf70), IRIS = hex(0xb6a2ff), SKY = hex(0x84c8ff), PEACH = hex(0xffaa89), MINT = hex(0x89e7c7), ROSE = hex(0xff979c), DETAIL = hex(0xc9d5dc);
const SUMMARY_ROWS = 3, MAX_DUE = 6, MAX_TASKS = 6, DAILY_SHARE = 3, RECENT = 4, QUEUE = 8, WAITING = 4, FIRST_HOUR = 7, CLOSED = "summary-closed", RANK: Record<string, number> = { pending: 0, needs: 1, alert: 2, ready: 3 };
const eventTint = (kind: string) => (["error", "failed"].includes(kind) ? ROSE : ["pending", "warning", "waiting"].includes(kind) ? AMBER : ["success", "ok", "draft", "ready"].includes(kind) ? TEAL : kind === "reminder" ? IRIS : SKY);
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`, art = (order: Order) => [messageDesign(order), order.size].filter(Boolean).join(" · ");
const tell = (command: DeskCommand) => void store.command(command);

const Card = ({ tint, gap = 13, children }: { tint: string; gap?: number; children: ComponentChildren }) => <section class="board-card" style={{ "--tint": tint, gap }}>{children}</section>;
const Mark = ({ icon, tint }: { icon: string; tint: string }) => <span class="board-icon" style={{ color: tint, background: fade(tint, 0.13) }}><Icon name={icon} size={14.5} weight={2.3} /></span>;
const Line = ({ tint, onClick, help, children, style }: { tint: string; onClick: () => void; help?: string; children: ComponentChildren; style?: preact.JSX.CSSProperties }) => <button type="button" class="board-line" title={help} style={{ "--tint": tint, ...style }} onClick={onClick}>{children}</button>;
const More = ({ tint, children, onClick }: { tint: string; children: ComponentChildren; onClick: () => void }) => <Press style={{ color: tint, fontWeight: 500, fontSize: 13, alignSelf: "flex-start" }} onClick={onClick}>{children}</Press>;
const Head = ({ title, note, icon, tint, count, onClick }: { title: string; note?: string; icon: string; tint: string; count?: number; onClick: () => void }) => <Line tint={tint} onClick={onClick}><H gap={10} grow><Mark icon={icon} tint={tint} /><V gap={2}><T size={17} weight={700} lines={1}>{title}</T>{note && <T size={13} color={DETAIL} lines={1}>{note}</T>}</V>
  {count !== undefined && <T size={13} weight={700} mono color={tint} style={{ padding: "0 7px", lineHeight: "21px", borderRadius: 99, background: fade(tint, 0.13) }}>{count}</T>}<Spacer min={3} /><Icon name="chevron.right" size={12} weight={2.4} color={tint} /></H></Line>;

/** What waits for an answer, most pressing first. */
export function openThreads() {
  const list = store.threads.filter((one) => !one.notice && stateOf(one) in RANK);
  return list.sort((a, b) => (!!a.urgency !== !!b.urgency ? (a.urgency ? -1 : 1) : RANK[stateOf(a)] - RANK[stateOf(b)] || a.receivedAt.localeCompare(b.receivedAt)));
}
const go = (thread: Thread) => { inbox.open("inbox"); inbox.select(thread.id); nav.go("inbox"); }, jump = (id: string) => { inbox.jump(id); nav.go("inbox"); }, shelf = (name: "inbox" | "sent") => { inbox.open(name); nav.go("inbox"); }, dash = () => nav.open("Orders"), tasksPage = () => nav.go("tasks");
const closedToday = () => localStorage.getItem(CLOSED) === days.today();

const SHIP: [RegExp, string, string][] = [[/^Delivered/, "checkmark.circle.fill", TEAL], [/^In transit/, "shippingbox.fill", SKY], [/^Labels? created/, "tag.fill", IRIS]];
function ShipmentLine({ ship }: { ship: NonNullable<Thread["shipment"]> }) {
  const [, icon, tint] = SHIP.find(([start]) => start.test(ship.title)) ?? [null, "clock", AMBER], detail = [ship.packages > 1 ? `${ship.packages} packages` : "", ship.eta].filter(Boolean).join("  ·  ");
  return <H gap={6} size={13} weight={500} color={tint}><Icon name={icon} size={13} /><T>{ship.title}</T>{detail && <T color={DETAIL}>·  {detail}</T>}</H>;
}
const Unready = () => <T size={13} color={C.muted}>Dashboard not loaded</T>;

export function TodayView({ onSetup, onActivity }: { onSetup: () => void; onActivity: () => void }) {
  useModel(store, board, inbox, mac);
  const now = useNow(), [adding, setAdding] = useState<{ at: DOMRect; thread?: Thread } | null>(null), [here, setHere] = useState<boolean | null>(null);
  // The Mac says whether its summary card is open. Without that, it opens each morning here.
  const shared = store.isAdmin ? mac.today?.summaryOpen : undefined, answers = store.sees("inbox"), orders = store.can("orders"), summary = here ?? shared ?? (days.hour(new Date(now)) >= FIRST_HOUR && !closedToday());
  useEffect(() => setHere(null), [shared]);
  const toggle = (on: boolean) => { setHere(on); if (on) localStorage.removeItem(CLOSED); else localStorage.setItem(CLOSED, days.today()); if (mac.today && store.isAdmin) void store.command({ type: "today.summary", on }, true); };
  const open = openThreads(), due = dueOrders(board.orders), known = board.state === "ready" || !!board.orders.length, urgent = open.filter((one) => one.urgency).length, remind = mac.tasksDue, late = due.overdue.length, ships = due.today.length, gmail = mac.setup?.gmail;
  const plan = [open.length ? `${open.length} to answer${urgent ? ` (${urgent} urgent)` : ""}` : "", ships ? `${plural(ships, "order ships", "orders ship")} today` : "", late ? `${late} overdue` : "", remind ? `${plural(remind, "task", "tasks")} due` : ""].filter(Boolean).join(" · ") || "Nothing needs you right now.";
  const fact = (text: string, tint: string, onClick: () => void) => <button type="button" class="fact" style={{ "--tint": tint }} onClick={onClick}>{text}</button>;
  const part = (title: string, count: number, tint: string, none: string, onAll: () => void, rows: ComponentChildren) => { const sure = title === "Reply" || known; return <V gap={8} grow><Line tint={tint} onClick={onAll} style={{ alignSelf: "flex-start" }}><H gap={7}><T size={20} weight={700} mono color={count ? tint : C.muted}>{sure ? count : "–"}</T><T size={14.5} weight={600}>{title}</T></H></Line>{!sure ? <Unready /> : !count ? <T size={13} color={C.muted}>{none}</T> : rows}{sure && count > SUMMARY_ROWS && <More tint={tint} onClick={onAll}>+{count - SUMMARY_ROWS} more</More>}</V>; };
  const row = (key: string, name: string, detail: string, tint: string, onClick: () => void) => <Line key={key} tint={AMBER} onClick={onClick}><H gap={6}><T size={13.5} weight={500} wide style={{ maxWidth: "65%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name || "Unnamed"}</T><T size={12.5} color={tint} lines={1}>{detail}</T></H></Line>;
  const shop = (name: string, icon: string, tint: string, url: string) => <button type="button" class="shop-card" title={`Open ${name} in your browser`} style={{ "--tint": tint }} onClick={() => openLink(url)}><Mark icon={icon} tint={tint} /><T size={14.5} weight={600}>{name}</T><Spacer /><Icon name="arrow.up.right" size={12} weight={2.6} color={tint} /></button>;
  const shortcut = (name: string, url: string, icon: string, tint: string) => <Line tint={tint} onClick={() => openLink(url)}><H gap={10} minH={18}><span style={{ width: 19, display: "grid", placeItems: "center" }}><Icon name={icon} size={14} color={tint} /></span><T size={14} weight={500}>{name}</T><Spacer /><Icon name="arrow.up.right" size={12} weight={2.4} color={tint} /></H></Line>;
  return <div class="today"><div class="strip" /><div class="scroll grow"><V gap={16} pad={23} maxW={1320} style={{ margin: "0 auto" }}>
    <H gap={14} pad={[3, 0]}><span class="sun"><Icon name="sun.max.fill" size={28} color={AMBER} /></span><V gap={4}><T size={27} weight={700}>Today</T><T size={14} color={DETAIL}>{days.label(days.today(now), { weekday: "long", month: "long", day: "numeric" })}  ·  Las Vegas</T>
      {!summary && <H gap={8} wrap pad={[5, 0, 0, 0]}>{!!open.length && fact(`${open.length} to answer`, TEAL, () => shelf("inbox"))}{!!late && fact(`${plural(late, "order", "orders")} late`, ROSE, dash)}{!!ships && fact(`${ships} due today`, AMBER, dash)}{!!remind && fact(`${plural(remind, "task", "tasks")} due`, IRIS, tasksPage)}{!open.length && !late && !ships && !remind && <H gap={6} color={TEAL}><Icon name="checkmark.circle.fill" size={14} /><T size={14} weight={600}>Nothing needs you right now</T></H>}</H>}</V>
      <Spacer />{!summary && <PillButton name="Daily summary" icon="list.bullet.clipboard" onClick={() => toggle(true)} />}{mac.tasks && <PillButton name="New task" icon="plus" primary onClick={(event) => setAdding({ at: placeOf(event) })} />}</H>
    {summary && <Card tint={AMBER} gap={14}><H gap={10}><Mark icon="list.bullet.clipboard.fill" tint={AMBER} /><V gap={2}><T size={17} weight={700}>Daily summary</T><T size={14} color={DETAIL}>{plan}</T></V><Spacer /><ActionButton name="Got it" icon="checkmark" onClick={() => toggle(false)} /></H>
      <H gap={18} align="start">{answers && part("Reply", open.length, TEAL, "Nothing to answer", () => shelf("inbox"), open.slice(0, SUMMARY_ROWS).map((one) => { const held = holdOf(one); return row(one.id, one.name, held ? "On hold" : one.urgency || stateLabel(stateOf(one)), held ? AMBER : one.urgency ? ROSE : DETAIL, () => go(one)); }))}
        {orders && part("Ships today", ships, AMBER, "Nothing ships today", dash, due.today.slice(0, SUMMARY_ROWS).map((one) => row(one.id, customer(one), art(one), DETAIL, () => nav.showOrder(one))))}{orders && part("Overdue", late, ROSE, "Nothing is late", dash, due.overdue.slice(0, SUMMARY_ROWS).map((one) => row(one.id, customer(one), `Due ${dueLabel(one)}`, ROSE, () => nav.showOrder(one))))}</H></Card>}
    {answers && <V gap={11}><H gap={12}><T size={15.5} weight={600}>Shop inboxes</T><Spacer />{gmail && !gmail.connected && !gmail.busy && !gmail.failed && <Line tint={SKY} help="Add routed email, shop alerts and contact forms. It is connected on your Mac." onClick={onSetup}><H gap={7} color={SKY}><Icon name="envelope" size={13} /><T size={13} weight={500}>Connect Gmail (optional)</T></H></Line>}</H>
      <H gap={12}>{shop("EverwoodUS", "storefront.fill", PEACH, "https://www.etsy.com/messages")}{shop("WoodForm", "hammer.fill", IRIS, "https://www.etsy.com/messages")}{shop("Shopify Inbox", "bubble.left.and.bubble.right.fill", MINT, "https://inbox.shopify.com")}</H><T size={13} color={DETAIL}>Shops open in your browser. Live chats don’t sync automatically.</T></V>}
    {gmail && (gmail.connected || gmail.busy || gmail.failed) && (() => { const tint = gmail.busy ? SKY : gmail.failed ? ROSE : gmail.stale ? AMBER : TEAL, last = (gmail.stale || !gmail.status) && gmail.lastCheck ? `Last checked ${shortDate(gmail.lastCheck, true)}` : "", line = gmail.failed || !last ? gmail.status : last; return <H gap={12} pad={[8, 14]} r={12} bg={fade(tint, 0.08)} border={fade(tint, 0.18)}>{gmail.busy ? <span style={{ width: 28, display: "grid", placeItems: "center" }}><Spinner /></span> : <Mark icon={gmail.failed || gmail.stale ? "exclamationmark.triangle.fill" : "envelope.badge.fill"} tint={tint} />}
      <V gap={4}><T size={14.5} weight={600} color={tint}>{gmail.busy ? "Checking Gmail…" : gmail.failed ? (gmail.unreachable ? "Can’t reach Gmail" : "Gmail check failed") : gmail.stale ? "Gmail · Check overdue" : gmail.automatic ? "Gmail · Checking every minute" : "Gmail · Manual checks"}</T>{line && <T size={13} color={DETAIL}>{line}</T>}</V><Spacer min={5} /><ActionButton name="Check now" icon="arrow.clockwise" disabled={gmail.busy} onClick={() => tell({ type: "mail.check" })} /></H>; })()}
    {answers && mac.today?.trouble && <H gap={8} pad={[10, 14]} r={12} bg={fade(AMBER, 0.08)} color={AMBER}><Icon name="exclamationmark.triangle.fill" size={14} /><T size={13.5} weight={500}>{mac.today.trouble}</T>{mac.setup?.missed.reconnect && !mac.setup.chat.problem && <><Spacer min={5} /><ActionButton name="Reconnect" icon="link" disabled={mac.setup.missed.asking} onClick={() => tell({ type: "missed.reconnect" })} /></>}</H>}
    <H gap={16} align="start">{answers && <V gap={16} grow><SendingStrip /><Queue open={open} connected={!!gmail?.connected} onSetup={onSetup} /><Waiting onRemind={store.sees("tasks") ? (at, thread) => setAdding({ at, thread }) : undefined} /><Recent onActivity={onActivity} /></V>}
      <V gap={16} style={{ flex: answers ? "0 1 354px" : "1 1 0", minWidth: 294 }}>{store.sees("tasks") && <Agenda now={now} onSetup={onSetup} onNew={(at) => setAdding({ at })} />}
        {orders && <Card tint={PEACH}><Head title="Orders due" note="Late or due today" icon="shippingbox.fill" tint={PEACH} count={board.state === "ready" ? due.all.length : undefined} onClick={dash} />
          {board.state === "loading" ? <GhostLines rows={3} /> : board.state === "failed" && !board.orders.length ? <T size={14} color={AMBER}>The dashboard couldn’t be reached.</T> : <>{board.state === "failed" && <T size={13} color={AMBER}>The dashboard couldn’t be reached. Showing the last check.</T>}{!due.all.length && <T size={14} color={DETAIL}>Nothing due today or overdue.</T>}
            {due.all.slice(0, MAX_DUE).map((order) => { const isLate = dueKey(order) !== days.today(now); return <Line key={order.id} tint={PEACH} onClick={() => nav.showOrder(order)}><H gap={8} align="start"><OrderPhoto order={order} size={30} /><V gap={4} grow><H gap={8}><T size={14.5} weight={500} lines={1}>{customer(order) || "Unnamed order"}</T><Spacer /><T size={13} weight={600} wide color={isLate ? ROSE : AMBER}>{isLate ? `Late · ${dueLabel(order)}` : "Today"}</T></H><T size={13} color={DETAIL} lines={1}>{[art(order), order.status].filter(Boolean).join("  ·  ")}</T></V></H></Line>; })}
            {due.all.length > MAX_DUE && <More tint={PEACH} onClick={dash}>See all {due.all.length} in the dashboard</More>}</>}</Card>}
        <Card tint={PEACH} gap={12}><H gap={10}><Mark icon="square.grid.2x2.fill" tint={PEACH} /><T size={15.5} weight={600}>Shop shortcuts</T></H>{shortcut("Etsy Shop Manager", "https://www.etsy.com/your/shops/me/dashboard", "storefront.fill", PEACH)}{shortcut("Shopify orders", "https://admin.shopify.com", "bag.fill", MINT)}{store.isAdmin && shortcut("Everwood mail", "https://mail.google.com/mail/u/0/#label/Everwood", "envelope.fill", SKY)}</Card></V></H></V></div>
    {adding && <TaskEditor at={adding.at} thread={adding.thread} onClose={() => setAdding(null)} />}</div>;
}
function Queue({ open, connected, onSetup }: { open: Thread[]; connected: boolean; onSetup: () => void }) {
  const paired = store.paired && !store.unpaired;
  return <Card tint={TEAL}><Head title="Needs your answer" note="Messages and drafts" icon="tray.full.fill" tint={TEAL} count={paired ? open.length : undefined} onClick={() => shelf("inbox")} />
    {!paired ? <><T size={14} color={DETAIL}>{store.words("Messages come from Everwood Inbox on your Mac.")}</T><More tint={TEAL} onClick={onSetup}>{store.words("Connect to your Mac")}</More></> : !store.loaded ? <GhostLines rows={3} /> : !open.length && <T size={14} color={DETAIL}>{connected ? "No open items in the last check." : "No open items in the saved inbox."}</T>}
    {open.slice(0, QUEUE).map((one) => { const state = stateOf(one), hold = holdOf(one); return <><HRule key={`${one.id}line`} /><Line key={one.id} tint={TEAL} onClick={() => go(one)}><V gap={7}><H gap={10}><Identity thread={one} size={34} /><V gap={3}><T size={15} weight={600} lines={1}>{one.name}</T><H gap={6} size={12.5} color={C.muted}><SourceMark source={one.source} size={14} />{shortDate(one.receivedAt, true)}</H></V><Spacer />
      {["ready", "needs"].includes(state) && one.urgency && <UrgentChip urgency={one.urgency} />}{!hold && <StateChip state={state} />}</H><T size={14.5} weight={600} lines={1}>{one.subject}</T><MessageOrderLine orders={board.context(one)} />{hold ? <HoldNotice reason={hold.reason} compact /> : <T size={14} color={DETAIL} lines={2} style={{ lineHeight: 1.4 }}>{oneLine(snippet(one))}</T>}{one.shipment && <ShipmentLine ship={one.shipment} />}</V></Line></>; })}
    {open.length > QUEUE && <More tint={TEAL} onClick={() => shelf("inbox")}>See all {open.length} conversations</More>}</Card>;
}
function Waiting({ onRemind }: { onRemind?: (at: DOMRect, thread: Thread) => void }) {
  const list = (mac.today?.waiting ?? []).flatMap((one) => { const thread = store.threads.find((talk) => talk.id === one.thread); return thread ? [{ ...one, thread }] : []; });
  if (!list.length) return null;
  return <Card tint={AMBER}><Head title="Waiting on the customer" note="You answered. They haven’t yet." icon="clock.fill" tint={AMBER} count={list.length} onClick={() => shelf("sent")} />
    {list.slice(0, WAITING).map(({ thread, preview }) => { const has = !!mac.tasksOf(thread.id).length; return <H gap={10} key={thread.id}><Line tint={AMBER} onClick={() => jump(thread.id)} style={{ flex: 1 }}><H gap={11}><Identity thread={thread} /><V gap={4}><T size={14.5} weight={600} lines={1}>{thread.name}</T><T size={13} color={DETAIL} lines={2}>{oneLine(preview)}</T></V></H></Line>
      {onRemind && <Press help={`Follow up with ${thread.name}`} style={{ width: 28, height: 28, justifyContent: "center", borderRadius: "50%", color: AMBER, background: fade(AMBER, 0.1), flex: "none" }} onClick={(event) => (has ? tasksPage() : onRemind(placeOf(event), thread))}><Icon name={has ? "bell.fill" : "bell.badge"} size={14} /></Press>}</H>; })}</Card>;
}
function Recent({ onActivity }: { onActivity: () => void }) {
  const seen = new Set<string>(), all = mac.today?.events ?? [], list = all.filter((one) => { const key = one.title + one.thread + days.when(one.at); return !seen.has(key) && !!seen.add(key); }).slice(0, RECENT), named = (id: string) => (id ? store.threads.find((one) => one.id === id) : undefined);
  return <Card tint={SKY}><Head title="Recent activity" icon="waveform.path.ecg" tint={SKY} onClick={onActivity} />{mac.today?.eventsProblem && <T size={13} color={AMBER}>{mac.today.eventsProblem}</T>}
    {!list.length ? <>{!store.threads.length && <T size={14} color={DETAIL}>No activity yet.</T>}{store.threads.slice(0, 3).map((one) => <Line key={one.id} tint={SKY} onClick={() => jump(one.id)}><H gap={6} size={13}><T lines={1}>{one.name}</T><Spacer /><T color={ink(stateOf(one))} lines={1}>{stateLabel(stateOf(one))}</T><T color={C.muted} wide>{shortDate(one.updatedAt)}</T></H></Line>)}</>
      : list.map((one) => { const thread = named(one.thread); return <Line key={one.id} tint={SKY} onClick={() => (thread ? jump(thread.id) : onActivity())}><H gap={10}><i class="dot" style={{ width: 7, height: 7, background: eventTint(one.kind) }} /><V gap={4}><T size={14} weight={500} lines={1}>{one.title}</T><T size={12.5} color={DETAIL} lines={1}>{[thread?.name, days.when(one.at)].filter(Boolean).join("  ·  ")}</T></V></H></Line>; })}</Card>;
}
function Agenda({ now, onSetup, onNew }: { now: number; onSetup: () => void; onNew: (at: DOMRect) => void }) {
  const { tasks } = mac, today = days.today(now), later = (one: Task) => !one.anytime && days.of(one.due) > today, rank = (one: Task) => (one.anytime ? 1 : later(one) ? 2 : 0);
  if (!tasks) return <Card tint={IRIS}><Head title="Tasks" icon="checklist" tint={IRIS} onClick={tasksPage} />{mac.older ? <T size={14} color={DETAIL}>Update Everwood Inbox on your Mac to see tasks here.</T> : store.paired ? <GhostLines rows={3} /> : <More tint={IRIS} onClick={onSetup}>{store.words("Connect to your Mac")}</More>}</Card>;
  // The daily list always keeps a few of the lines. Tasks for a later day only fill what is left.
  const list = [...mac.openTasks].sort((a, b) => rank(a) - rank(b) || a.due.localeCompare(b.due)), listed = mac.dailyLeft, near = list.filter((one) => !later(one)).slice(0, MAX_TASKS - Math.min(DAILY_SHARE, listed.length)), lines = listed.slice(0, MAX_TASKS - near.length), first = [...near, ...list.filter(later).slice(0, MAX_TASKS - near.length - lines.length)], count = list.length + listed.length;
  const circle = (tint: string, onClick: () => void) => <Press help="Complete" style={{ color: tint, flex: "none", marginTop: 1 }} onClick={onClick}><Icon name="circle" size={16} /></Press>;
  return <Card tint={IRIS}><Head title="Tasks" icon="checklist" tint={IRIS} count={count} onClick={tasksPage} />
    {first.map((one) => <H gap={9} align="start" key={one.id}>{circle(IRIS, () => tell({ type: "task.done", task: one.id, on: true }))}<Line tint={IRIS} style={{ flex: 1 }} onClick={() => (one.thread && store.threads.some((talk) => talk.id === one.thread) ? jump(one.thread) : tasksPage())}><V gap={4}><T size={14.5} weight={500} lines={2}>{one.title}</T><T size={13} color={!one.anytime && Date.parse(one.due) <= now ? AMBER : IRIS}>{one.anytime ? one.source || "No set time" : days.when(one.due, new Date(now))}</T></V></Line></H>)}
    {lines.map((line) => <H gap={9} align="start" key={line.id}>{circle(AMBER, () => tell({ type: "daily.done", line: line.id, on: true }))}<Line tint={IRIS} help={line.text.replaceAll("**", "")} style={{ flex: 1 }} onClick={tasksPage}><T size={14} lines={2}><Bold text={line.text} /></T></Line></H>)}
    {count > first.length + lines.length && <More tint={IRIS} onClick={tasksPage}>See all {count} tasks</More>}
    {!tasks.daily.shown ? store.isAdmin && <Press help="Your Mac asks once to let Everwood Inbox read it" style={{ gap: 7, color: hex(0xffc56f), fontWeight: 600, fontSize: 13, minHeight: 24 }} onClick={() => tell({ type: "daily.show", on: true })}><Icon name="sun.max.fill" size={14} />Show the 8 AM daily list here</Press> : tasks.daily.problem && <T size={13} color={AMBER}>{tasks.daily.problem}</T>}
    <H size={14}>{!count && <><T color={DETAIL}>Nothing to do.</T><Spacer min={3} /></>}<Press style={{ gap: 7, color: IRIS, fontWeight: 600, fontSize: 13, minHeight: 24 }} onClick={(event) => onNew(placeOf(event))}><Icon name="plus" size={13} />New task</Press></H></Card>;
}
