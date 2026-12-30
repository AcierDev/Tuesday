// The list of conversations and the one that is open.
import { memo } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { board, type Context } from "./board.ts";
import { format, HERE } from "./days.ts";
import { C, contextMenu, fade, H, hex, HRule, menu, openMenu, PanelEdge, Press, SearchField, Spacer, Symbol as Icon, T, useKey, V, Button } from "./kit.tsx";
import { HoldNotice, Identity, ink, shortDate, SourceMark, stateLabel, UrgentChip } from "./inbox-parts.tsx";
import { useModel, useSaved } from "./model.ts";
import { Glide, useLeaving } from "./motion.tsx";
import { MessageOrderLine, ReadingPane } from "./reading-pane.tsx";
import { holdOf, inbox, isPinned, isSending, oneLine, SHELVES, snippet, SOURCES, stateOf } from "./shelves.ts";
import { store, type Thread } from "./store.ts";

const LIST: [number, number] = [240, 520], LIST_WIDTH = 300, READING = 520;
/** Cards built at a time, and how far below the window the next ones are made ready. */
const PAGE = 40, AHEAD_PX = 1600;
type CardProps = { thread: Thread; active: boolean; state: string; pinned: boolean; orders: Context; /** Dates read differently the next day. */ today: string };
/** Drawn again only when something on this card changes. */
const RowCard = memo(function RowCard({ thread, active, state, pinned, orders }: CardProps) {
  const hold = holdOf(thread), waiting = ["ready", "needs"].includes(state), row = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (active) row.current?.scrollIntoView({ block: "nearest" }); }, [active]);
  return <button type="button" ref={row} class={`row-card${active ? " on" : ""}`} aria-current={active || undefined} style={{ "--ink": ink(state) }} onClick={() => inbox.select(thread.id)} onContextMenu={contextMenu(() => menu([
    waiting && { name: "Mark as sent", onClick: () => inbox.mark(thread, "sent") }, (waiting || state === "alert") && { name: "Mark as read", onClick: () => inbox.mark(thread, "read") },
    thread.markedSent ? { name: "Undo sent mark", onClick: () => inbox.mark(thread, "undo") } : state === "closed" && { name: "Restore to inbox", onClick: () => inbox.mark(thread, "undo") },
    { name: pinned ? "Unpin" : "Pin", onClick: () => inbox.pin(thread) }]))}>
    <H gap={9}><Identity thread={thread} /><T size={14.5} weight={600} lines={1}>{thread.name}</T><SourceMark source={thread.source} /><Spacer />{pinned && <Icon name="pin.fill" size={11} color={C.accent} />}</H>
    <H gap={9} align="baseline"><T size={14} weight={600} lines={1} style={{ flex: 1 }}>{thread.subject}</T><T size={12} color={C.muted} wide>{shortDate(thread.updatedAt)}</T></H>
    {!thread.notice && <MessageOrderLine orders={orders} />}
    {hold ? <HoldNotice reason={hold.reason} compact /> : <T size={13} color={C.muted} lines={2} style={{ lineHeight: 1.32 }}>{oneLine(snippet(thread))}</T>}
    <H gap={6} size={12} color={C.quiet}>{(!hold || !waiting) && <><i class="dot" style={{ background: ink(state) }} /><T weight={500} color={ink(state)} wide>{stateLabel(state)}</T></>}{waiting && thread.urgency && <UrgentChip urgency={thread.urgency} />}<Spacer />
      {!!thread.files.length && <><Icon name="paperclip" size={12} />{thread.files.length}</>}{thread.messages.length > 1 && <><Icon name="bubble.left" size={12} style={{ marginLeft: 4 }} />{thread.messages.length}</>}</H>
  </button>;
});
/** Builds the next cards before the end of the list comes into view. */
function MoreCards({ onNear }: { onNear: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { const watch = new IntersectionObserver((seen) => { if (seen.some((one) => one.isIntersecting)) onNear(); }, { root: end.current!.parentElement, rootMargin: `${AHEAD_PX}px` }); watch.observe(end.current!); return () => watch.disconnect(); }, []);
  return <div ref={end} style={{ height: 1 }} />;
}
/** Outgoing replies stay above the list, whichever shelf is open. */
export function SendingStrip() {
  const going = inbox.going();
  if (!going.length) return null;
  const active = going.filter((one) => !inbox.justSent.has(one.id)), blue = ink("sending");
  const canStop = (one: Thread) => { const send = store.sendOf(one); return !store.stopping(one) && (send?.state === "waiting" || (send?.type === "send" && send.state === "taken") || !!one.stop); };
  return <V gap={7} pad={[9, 14]} bg={fade(blue, 0.07)} class="reveal"><H gap={5}><Icon name={active.length ? "paperplane.fill" : "checkmark.circle"} size={12} color={active.length ? blue : C.good} /><T size={12.5} weight={600} color={active.length ? blue : C.good}>{active.length ? `Sending · ${active.length}` : "Sent"}</T><Spacer />{active.some(canStop) && <T size={11.5} color={C.muted} lines={1}>Click × to reopen &amp; cancel</T>}</H>
    <H gap={5} class="scroll-x quiet-scroll">{going.map((one) => { const sent = inbox.justSent.has(one.id), stop = !sent && canStop(one), stopping = store.stopping(one), tint = sent ? C.good : stopping ? C.muted : blue, action = sent ? "Sent" : stop ? "Open and cancel" : stopping ? "Canceling…" : "Too late to cancel";
      return <Press key={one.id} help={`${one.name} · ${one.source} · ${one.subject}\n${action}`} style={{ width: 68, flex: "none", flexDirection: "column", gap: 4 }} onClick={() => { if (sent) inbox.jump(one.id); else { inbox.select(one.id); if (stop) void store.cancel(one); } }}>
        <span style={{ position: "relative", padding: 3, marginTop: 2, borderRadius: "50%", boxShadow: `inset 0 0 0 ${inbox.selected === one.id ? 2.5 : 1.5}px ${tint}, 0 0 4px ${fade(tint, 0.45)}` }}><Identity thread={one} size={29} /><span style={{ position: "absolute", top: -1, right: -4, borderRadius: "50%", background: C.rail }}><span key={action} class="swap" style={{ display: "block" }}><Icon name={sent ? "checkmark.circle" : stop ? "xmark.circle" : stopping ? "clock" : "paperplane.circle"} size={14} color={tint} /></span></span></span>
        <T size={11.5} weight={500} lines={1} style={{ maxWidth: 68 }}>{one.name}</T></Press>; })}</H></V>;
}
function ThreadList({ list, current }: { list: Thread[]; current?: Thread }) {
  const field = useRef<HTMLInputElement>(null), mark = inbox.lastMark, view = `${inbox.shelf}|${inbox.source}|${inbox.search}`, [more, setMore] = useState({ view, count: PAGE }), today = format({ dateStyle: "short" }, HERE).format(new Date());
  // Only a card someone just dealt with slides off. Another shelf, a search or new mail changes the list at once.
  const box = useRef<HTMLDivElement>(null), drawn = useRef({ view, ids: new Set<string>() }), ids = new Set(list.map((one) => one.id)), left = drawn.current.view === view ? [...drawn.current.ids].filter((id) => !ids.has(id)) : [], dealt = left.length === 1 && (mark?.id === left[0] || store.threads.some((one) => one.id === left[0] && isSending(one))) ? left[0] : "";
  useLeaving(box, dealt);
  drawn.current = { view, ids };
  const built = Math.max(more.view === view ? more.count : PAGE, list.findIndex((one) => one.id === current?.id) + 1), cards = list.slice(0, built);
  useEffect(() => { if (inbox.find) field.current?.focus(); }, [inbox.find]);
  const sources = (event: MouseEvent) => openMenu(event, SOURCES.map((name) => ({ name, checked: name === inbox.source, onClick: () => inbox.set({ source: name }) })));
  return <V grow bg={C.rail} style={{ position: "relative", height: "100%" }}><div class="strip" />
    <H gap={8} pad={[19, 19, 0, 19]}><T size={22} weight={600} wide>{inbox.search ? "Search" : SHELVES[inbox.shelf].name}</T><T size={14} weight={500} color={C.muted} style={{ paddingTop: 5 }}>{list.length}</T><Spacer /><Press help="Filter by source" onClick={sources}><Icon name="line.3.horizontal.decrease.circle" size={14.5} color={C.accent} /></Press></H>
    <div style={{ padding: "13px 16px 14px" }}><SearchField label="Search all threads" value={inbox.search} onInput={(search) => inbox.set({ search })} input={field} width="100%" /></div>
    {inbox.source !== "All" && <H justify="center" pad={[0, 0, 10, 0]}><button type="button" class="sys" title="Show every source" aria-label={`Stop filtering by ${inbox.source}`} onClick={() => inbox.set({ source: "All" })}><H gap={7}><SourceMark source={inbox.source} size={14} />×</H></button></H>}
    <SendingStrip /><HRule />
    <V box={box} grow scroll pad={9} gap={5} class="card-list">{cards.map((thread, at) => <div key={thread.id} class="card-spot" data-card={thread.id} style={{ "--ink": ink(stateOf(thread)) }}>{thread.id === current?.id && <Glide key={view} group="card" class="card-light" />}<RowCard thread={thread} active={thread.id === current?.id} state={stateOf(thread)} pinned={isPinned(thread)} orders={board.context(thread)} today={today} />{at < list.length - 1 && <HRule m={[5, 13, 0, 13]} />}</div>)}{built < list.length && <MoreCards key={`${view}|${built}`} onNear={() => setMore({ view, count: built + PAGE })} />}
      {!list.length && <T center color={C.muted} style={{ paddingTop: 38 }}>{inbox.search ? "No matching threads." : inbox.going().length ? "No other conversations here." : "No threads here yet."}</T>}</V>
    {mark && <H key={`${mark.id}${mark.sent}`} class="undo-note" gap={10} pad={[11, 14]} r={12} bg={hex(0x1c2a44)} border={hex(0x9acffd, 0.35)} style={{ position: "absolute", left: 10, right: 10, bottom: 10, boxShadow: `inset 0 0 0 1px ${hex(0x9acffd, 0.35)}, 0 4px 24px rgb(0 0 0 / 45%)` }} size={14} weight={600}><Icon name={mark.sent ? "checkmark" : "envelope.open"} size={14} color={C.accent} /><V gap={1} grow><T lines={1}>{mark.name}</T><T size={10} weight={400} color={C.muted}>{mark.sent ? "Marked as sent" : "Marked as read"}</T></V><Press style={{ color: C.accent }} onClick={() => inbox.undoMark()}>Undo</Press></H>}
  </V>;
}
export function InboxView({ room, onSetup }: { /** The window without the sidebar. */ room: number; onSetup: () => void }) {
  useModel(inbox, store, board);
  const [width, setWidth] = useSaved("list-width", LIST_WIDTH), shown = Math.max(LIST[0], Math.min(width, LIST[1], room - READING)), list = inbox.list(), current = inbox.current(list);
  useKey("ctrl+z", () => { if (inbox.lastMark) inbox.undoMark(); });
  return <H align="stretch" grow style={{ height: "100%" }}><div style={{ width: shown, flex: "none", display: "flex" }}><ThreadList list={list} current={current} /></div><PanelEdge width={width} shown={shown} range={LIST} standard={LIST_WIDTH} onChange={setWidth} />
    {current ? <ReadingPane key={current.id} thread={current} width={room - shown} />
      : <V grow align="center" justify="center" gap={14}><Icon name={inbox.going().length ? "paperplane.circle" : "tray"} size={34} color={C.accent} /><T size={17} weight={600}>{!store.paired ? store.isAdmin ? "Your private inbox" : "Customer messages" : inbox.going().length ? "No other conversations here" : "No conversations in this view"}</T>
        {inbox.going().length ? <T color={C.muted}>Select a circle above the list to reopen a reply.</T> : <Button onClick={() => (store.paired ? inbox.open("all") : onSetup())}>{store.paired ? "View all threads" : store.words("Connect to your Mac")}</Button>}</V>}</H>;
}
