// One conversation: its messages, the customer's orders, and the reply. The Mac app's ReadingPane, OrderContext and ShipmentView.
import { Fragment } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { board, type Context } from "./board.ts";
import { LIMITS } from "./config.ts";
import { days } from "./days.ts";
import type { DeskCommand } from "./desk-types.ts";
import { AttachedFiles, AttachmentCard, FileViewer, MessageFiles, type Look } from "./files-view.tsx";
import { HoldNotice, Identity, shortDate, SourceMark, StateChip, UrgentChip } from "./inbox-parts.tsx";
import { ActionButton, Area, Button, C, Confirm, fade, Field, H, hex, HRule, Linked, menu, MiniButton, openMenu, placeOf, Popover, Press, Sheet, Spacer, Spinner, Symbol as Icon, T, Tiny, V, VRule } from "./kit.tsx";
import { mac } from "./mac-data.ts";
import { useModel } from "./model.ts";
import { Glide } from "./motion.tsx";
import { copy, openLink } from "./native.ts";
import { nav } from "./nav.ts";
import { DesignPhoto, noteTag, TagChip } from "./order-parts.tsx";
import { active, crewNotes, dueLabel, isTouchUpKit, late, messageDesign, messageSpecs, parcelLabel, parcelStatus, receipt, type Match, type Order, stageOf } from "./orders.ts";
import { holdOf, inbox, isPinned, stateOf } from "./shelves.ts";
import { gapIn, mergeReply, store, type Answer, type FileRef, type Thread } from "./store.ts";
import { TaskEditor } from "./tasks-view.tsx";

const BESIDE = 690, ROOMY = 640, PANEL_WIDTH = 236, SHORT = 3, PEACH = hex(0xffb580), SKY = hex(0x9acffd), CHAT = hex(0x0b1322), ORANGE = hex(0xff9f0a);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// MARK: The customer's orders

export function MessageOrderLine({ orders: { primary, extra, none } }: { orders: Context }) {
  if (!primary) return <H gap={6} color={C.quiet}><Icon name="shippingbox" size={12} /><T size={12}>{none}</T></H>;
  return <H gap={8} size={12}><DesignPhoto order={primary.order} /><V gap={2}><H gap={4}>{!active(primary.order) && <Icon name="clock.arrow.circlepath" size={11} color={C.muted} />}<T weight={600} lines={1}>{messageDesign(primary.order)}</T>
    {!primary.verified && <span style={{ font: "500 10.5px Geist", color: C.amber, background: hex(0xffbf70, 0.11), padding: "1px 5px", borderRadius: 99, whiteSpace: "nowrap" }}>Same name</span>}{extra > 0 && <T color={C.accent} wide>+{extra}</T>}</H>
    {messageSpecs(primary.order) && <T color={C.muted} lines={2}>{messageSpecs(primary.order)}</T>}</V></H>;
}
function OrderCard({ match, onOpen }: { match: Match; onOpen: (order: Order) => void }) {
  const { order } = match, overdue = late(order), parcels = board.parcels[order.id] ?? [], due = dueLabel(order), specs = messageSpecs(order);
  const line = (icon: string, text: string, tint: string = C.text) => <H gap={7}><span style={{ width: 14, flex: "none", display: "grid", placeItems: "center" }}><Icon name={icon} size={icon === "circle.fill" ? 7 : 11} color={PEACH} /></span><T size={13} weight={500} color={tint}>{text}</T></H>;
  return <button type="button" class="vs" title="Open this order in the dashboard" style={{ gap: 7, padding: 11, borderRadius: 10, background: fade(PEACH, 0.07), boxShadow: `inset 0 0 0 1px ${fade(PEACH, 0.2)}` }} onClick={() => onOpen(order)}>
    {!match.verified && line("questionmark.circle", "Same name only", C.amber)}<DesignPhoto order={order} large /><T size={15} weight={600}>{messageDesign(order)}</T>{specs && <T size={13} weight={500} color={SKY}>{specs}</T>}
    {order.size && !order.size.includes('"') && !isTouchUpKit(order) && specs.includes("″") && <T size={12} color={C.muted}>{order.size} squares</T>}{receipt(order) && line("number", receipt(order), C.muted)}
    {active(order) ? <>{line("circle.fill", stageOf(order) ?? order.status ?? "No status", PEACH)}{due && line("calendar", order.onHold ? "Due date paused" : `${overdue ? "Late · due " : "Due "}${due}`, overdue ? C.rose : C.text)}{line("shippingbox", parcels.length ? parcelLabel(parcelStatus(parcels)) : board.labeled.has(order.id) ? "Label ready" : "No label yet")}</>
      : line("checkmark.circle", order.completedAt ? `Finished ${days.label(days.of(order.completedAt))}` : "Finished", C.good)}
    {crewNotes(order).filter((note) => !["vertical", "horizontal"].includes(note.toLowerCase())).map((note) => <span key={note}><TagChip tag={noteTag(note)} lines={4} /></span>)}</button>;
}
const OrderPanel = ({ matches, past, onOpen }: { matches: Match[]; past: Match[]; onOpen: (order: Order) => void }) => <V scroll gap={11} pad={14} bg={hex(0x0d1527)} style={{ height: "100%", flex: 1 }}>{!!matches.length && <Tiny>{matches.length > 1 ? "Orders" : "Order"}</Tiny>}{matches.map((one) => <OrderCard key={one.order.id} match={one} onOpen={onOpen} />)}
  {!!past.length && <><div style={{ paddingTop: 5 }}><Tiny>Past orders</Tiny></div>{past.map((one) => <OrderCard key={one.order.id} match={one} onOpen={onOpen} />)}</>}</V>;
/** A thin row for windows too narrow for the panel. */
function OrderStrip({ matches, past, primary, onOpen }: { matches: Match[]; past: Match[]; primary: Match; onOpen: (order: Order) => void }) {
  const [at, setAt] = useState<DOMRect | null>(null), { order, verified } = primary, extra = matches.length + past.length - 1, many = extra > 0 || !matches.length;
  return <><button type="button" class="hs" style={{ gap: 8, height: 43, padding: "0 21px", fontWeight: 500, background: fade(PEACH, many ? 0.03 : 0.05), flex: "none" }} title={many ? undefined : verified ? "Open this order in the dashboard" : "Matched by name only. Check that it’s the same customer."} onClick={(event) => (many ? setAt(placeOf(event)) : onOpen(order))}>
    <DesignPhoto order={order} />{(many || !verified) && <T color={PEACH} wide>{verified ? (active(order) ? "Order" : "Past order") : "Same name"}</T>}<T lines={1}>{messageDesign(order)}</T><T color={many ? C.muted : SKY} lines={1}>{messageSpecs(order)}</T>{extra > 0 && <T color={C.accent} wide>+{extra}</T>}{!many && <T color={C.muted} wide>{order.status}</T>}<Spacer />
    {!many && dueLabel(order) && <T color={late(order) ? C.rose : C.text} wide>{order.onHold ? "On hold" : `Due ${dueLabel(order)}`}</T>}<Icon name={many ? "chevron.down" : "chevron.right"} size={11} color={C.muted} /></button>
    {at && <Popover at={at} onClose={() => setAt(null)} w={280} h={330}><OrderPanel matches={matches} past={past} onOpen={(one) => { setAt(null); onOpen(one); }} /></Popover>}</>;
}

// MARK: The shipment

const SHIP: [RegExp, string, string][] = [[/^Delivered/, "checkmark.circle", C.good], [/^In transit/, "shippingbox.fill", hex(0x84c8ff)], [/^Labels? created/, "tag.fill", hex(0xc2aeff)]];
/** The draft with links for the packages it doesn't mention yet, or "" when there is nothing to add. */
function withTracking(thread: Thread, draft: string) {
  const ship = thread.shipment, bare = (text: string) => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (!ship || !SHIP.some(([start]) => start.test(ship.title))) return "";
  const links = ship.links.filter((one) => !bare(draft).includes(bare(one.number)) && !draft.includes(one.url)).map((one) => one.url);
  if (!links.length) return "";
  const section = [ship.carrier ? `${ship.carrier} tracking` : "Tracking", ...links].join("\n");
  return draft ? draft + (draft.endsWith("\n") ? "\n" : "\n\n") + section : section;
}
function ShipmentView({ thread, canDraft }: { thread: Thread; canDraft: boolean }) {
  const [details, setDetails] = useState<DOMRect | null>(null), [preview, setPreview] = useState<{ at: DOMRect; text: string } | null>(null), ship = thread.shipment!, [, icon, tint] = SHIP.find(([start]) => start.test(ship.title)) ?? [null, "clock", C.amber];
  const title = ship.carrier ? ship.title.replace(` · ${ship.carrier}`, "") : ship.title, packages = Math.max(ship.packages, ship.links.length), summary = [ship.carrier, packages > 0 ? plural(packages, "package") : ""].filter(Boolean).join(" · "), draft = store.draftOf(thread), text = canDraft ? withTracking(thread, draft) : "";
  return <H gap={12} pad={[0, 21]} bg={fade(tint, 0.055)} weight={500} style={{ flex: "none" }}><button type="button" class="hs grow" title="Show shipment details" style={{ gap: 8, height: 35 }} onClick={(event) => setDetails(placeOf(event))}><Icon name={icon} size={13} color={tint} /><T color={tint} wide>{title}</T><T color={C.muted} lines={1}>{summary}</T>{ship.eta && <T wide>{ship.eta}</T>}<Spacer /><Icon name="chevron.down" size={11} color={C.muted} /></button>
    {text && <Press help="Preview tracking in your draft" style={{ color: C.accent, gap: 5, flex: "none" }} onClick={(event) => setPreview({ at: placeOf(event), text })}><Icon name="plus" size={12} />Add tracking</Press>}
    {details && <Popover at={details} onClose={() => setDetails(null)} w={364}><V gap={12} pad={17} size={14} class="select"><H gap={7}><Icon name={icon} size={14} color={tint} /><T weight={600} color={tint}>{title}</T><Spacer />{ship.order && <T color={C.muted}>Order {ship.order}</T>}</H>{summary && <T>{summary}</T>}{/^Label/.test(ship.title) && <T color={C.muted}>Carrier pickup hasn’t been confirmed.</T>}{ship.eta && <T>Carrier delivery estimate · {ship.eta.replace("Est. ", "")}</T>}<HRule />
      {!ship.links.length ? <T color={C.muted}>No tracking numbers yet.</T> : <><V maxH={180} scroll>{ship.links.map((one, at) => <H gap={9} h={30} key={one.number}><T mono color={C.muted}>{at + 1}</T><T style={{ fontFamily: "Consolas, Menlo, monospace" }} lines={1}>{one.number}</T><Spacer /><Press help="Track with carrier" label={`Track package ${at + 1}`} onClick={() => openLink(one.url)}><Icon name="arrow.up.right.square" size={14} color={C.accent} /></Press></H>)}</V>
        <H>{ship.packages > ship.links.length && <T color={C.muted}>{ship.links.length} of {ship.packages} available</T>}<Spacer /><Button help="Copy all tracking numbers" onClick={() => copy(ship.links.map((one) => one.number).join("\n"))}>Copy all</Button></H></>}</V></Popover>}
    {preview && <Popover at={preview.at} onClose={() => setPreview(null)} w={398}><V gap={12} pad={17}><T weight={600}>Draft preview</T><V scroll maxH={210}><T size={14.5} select style={{ whiteSpace: "pre-wrap", lineHeight: 1.45 }}>{preview.text}</T></V>{preview.text !== text && <T color={ORANGE}>Couldn’t apply this preview. Check the latest draft and shipment.</T>}
      <H gap={8} justify="flex-end"><Button cancel onClick={() => setPreview(null)}>Cancel</Button><Button disabled={preview.text !== text} onClick={() => { store.write(thread, preview.text); setPreview(null); }}>Insert in draft</Button></H></V></Popover>}</H>;
}

// MARK: Saved replies

function SavedRepliesSheet({ start, onClose }: { start: string; onClose: () => void }) {
  const list = store.desk?.savedReplies ?? [], [chosen, setChosen] = useState(start), current = list.find((one) => one.id === chosen) ?? list.at(-1), [edit, setEdit] = useState<{ id: string; title: string; text: string } | null>(null), shown = edit?.id === current?.id ? edit! : current;
  const save = async () => { if (edit) await store.command({ type: "saved.change", ...edit }); };
  const leave = (then: () => void) => { void save(); setEdit(null); then(); };
  return <Sheet label="Saved replies" w={700} h={440} onClose={() => leave(onClose)}><H pad={[15, 20]}><T size={20} weight={700}>Saved replies</T><Spacer /><Button disabled={store.waitingFor("saved.add")} onClick={() => leave(() => { setChosen(""); void store.command({ type: "saved.add", text: "" }); })}>New reply</Button></H><HRule />
    <H grow align="stretch" style={{ minHeight: 0 }}><V w={215} scroll gap={3} pad={9} bg={C.rail} style={{ flex: "none" }}>{list.map((one) => <Press key={one.id} style={{ height: 34, flex: "none", padding: "0 11px", borderRadius: 8, fontSize: 14, fontWeight: one.id === current?.id ? 600 : 500, background: one.id === current?.id ? hex(0x60a5fa, 0.18) : undefined }} onClick={() => leave(() => setChosen(one.id))}><T lines={1}>{one.title || "Untitled"}</T></Press>)}</V><VRule />
      {shown ? <V grow gap={10} pad={16}><Field label="Name" value={shown.title} onInput={(title) => setEdit({ ...shown, title })} style={{ fontSize: 14, fontWeight: 600 }} /><textarea class="field" aria-label="Reply text" style={{ flex: 1, fontSize: 14.5, lineHeight: 1.45, background: C.page }} value={shown.text} onInput={(event) => setEdit({ ...shown, text: event.currentTarget.value })} />
        <H gap={8}><T size={12.5} color={C.muted}>[first name] becomes the customer’s first name.</T><Spacer /><Button danger onClick={() => { setEdit(null); setChosen(""); void store.command({ type: "saved.remove", id: shown.id }); }}>Delete</Button></H></V> : <V grow align="center" justify="center"><T color={C.muted}>No saved replies yet.</T></V>}</H><HRule />
    <H pad={[0, 20]} h={52}><T color={ORANGE}>{store.desk?.savedProblem}</T><Spacer /><Button onClick={() => leave(onClose)} prominent>Done</Button></H></Sheet>;
}

// MARK: Ask Codex and the email check

const CODEX_HELP = "Edit with Codex. It sees the conversation, the customer’s orders and tracking. If something is still missing, it asks the Messages chat. Private notes and files stay private.";
function AskCodex({ at, empty, request, onAsk, onClose }: { at: DOMRect; empty: boolean; request: string; onAsk: (words: string) => void; onClose: () => void }) {
  const [words, setWords] = useState(request), ready = !!words.trim(), go = () => { if (ready) onAsk(words.trim()); };
  return <Popover at={at} edge="top" onClose={onClose} w={340}><V gap={11} pad={15}><T size={14.5} weight={600}>{empty ? "What should the reply say?" : "What would you like to change?"}</T>
    <Area focus label="Instructions for Codex" placeholder={empty ? "Thank them and give the ship date." : "Make it shorter and keep the price."} min={52} max={110} value={words} onInput={(next) => setWords(next.slice(0, LIMITS.directions))} style={{ fontSize: 14, padding: 9 }} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); go(); } }} />
    <H gap={6}>{!empty && ["Shorter", "Warmer", "More direct"].map((word) => <Button small key={word} onClick={() => onAsk(`Make it ${word.toLowerCase()}.`)}>{word}</Button>)}<Spacer /><ActionButton name={empty ? "Write" : "Revise"} icon="sparkles" primary disabled={!ready} onClick={go} /></H></V></Popover>;
}
/** Gmail replies show the exact recipient before anything is sent. `checking` only looks in Sent. */
function GmailReview({ thread, files, checking, onClose }: { thread: Thread; files: FileRef[]; checking?: boolean; onClose: () => void }) {
  const start = useRef({ body: store.draftOf(thread), version: thread.updatedAt, files: files.map((one) => one.mark) }).current, [answer, setAnswer] = useState<Answer | null>(null), [tries, setTries] = useState(0);
  const current = thread.updatedAt === start.version && store.draftOf(thread) === start.body && ["ready", "needs"].includes(thread.state) && !holdOf(thread);
  useEffect(() => {
    let here = true;
    setAnswer(null);
    const take = (next: Answer) => { if (here) setAnswer(next); };
    if (!store.macAwake) take({ ok: false, message: "Your Mac needs to be awake for this. Your draft is saved." });
    else if (checking) void store.command({ type: "verify", thread: thread.id }, true).then(take);
    else void store.ask("prepare", thread, { body: start.body, files: start.files, seen: thread.attach }).then((ask) => store.answer(ask)).then(take);
    return () => { here = false; };
  }, [tries]);
  const row = (name: string, value: string, bold = false) => <H gap={14} align="baseline"><T color={C.muted} style={{ width: 56, flex: "none" }}>{name}</T><T weight={bold ? 700 : 400} select lines={3}>{value}</T></H>, sent = checking && answer?.ok;
  return <Sheet label="Review email" onClose={onClose} w={556} pad={25} bg={C.rail}><V gap={16} style={{ minHeight: 0 }}><H gap={8}><Icon name={sent ? "checkmark.circle" : "envelope"} size={17} /><T size={17} weight={700}>{sent ? "Reply sent" : checking ? "Check sent mail" : "Review email"}</T><Spacer /><T color={C.muted}>Gmail</T></H>
    {!answer && <H gap={8}><Spinner /><T>{checking ? "Checking sent mail…" : "Checking the latest message and recipient…"}</T></H>}
    {!checking && answer?.ok && <><V gap={7}>{row("To", answer.recipient ?? "", true)}{mac.setup?.gmail.account && row("From", mac.setup.gmail.account)}{row("Subject", answer.subject ?? "")}</V><V scroll r={10} pad={14} bg={C.shell} minH={125} style={{ maxHeight: "calc(100vh - 370px)" }}><T size={15} select style={{ whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{start.body}</T></V>
      {files.length ? files.map((file) => <H gap={6} key={file.id}><Icon name="paperclip" size={13} /><T lines={1}>{file.name}</T></H>) : <T color={C.muted}>No files attached</T>}{!current && <T color={ORANGE}>This thread changed. Reopen the conversation before sending.</T>}</>}
    {sent && <T color={C.good}>Confirmed in Gmail Sent and saved to the conversation.</T>}{answer && !answer.ok && <T color={ORANGE}>{answer.message}</T>}
    <H><Button cancel onClick={onClose}>{!answer || (!checking && answer.ok) ? "Cancel" : "Done"}</Button><Spacer />{answer && !answer.ok && <Button prominent onClick={() => setTries(tries + 1)}>{checking ? "Check sent mail" : "Try again"}</Button>}
      {!checking && answer?.ok && <ActionButton name="Send" icon="paperplane.fill" primary disabled={!current} onClick={() => { void store.ask("confirm", thread, { token: answer.token, body: start.body, files: start.files }); onClose(); }} />}</H></V></Sheet>;
}

// MARK: The conversation

export function ReadingPane({ thread, width }: { thread: Thread; width: number }) {
  useModel(inbox, store, board, mac);
  const state = stateOf(thread), hold = holdOf(thread), open = ["ready", "needs"].includes(state), waitsHere = open || state === "alert", draft = store.draftOf(thread), old = store.oldDraftOf(thread), pinned = isPinned(thread), { tab } = inbox, tasks = mac.tasksOf(thread.id), lines = thread.messages;
  const [look, setLook] = useState<Look | null>(null), [email, setEmail] = useState<"" | "send" | "check">(""), [sharing, setSharing] = useState(false), [reset, setReset] = useState(false), [all, setAll] = useState(false), [editing, setEditing] = useState(false);
  const orders = board.context(thread), beside = width >= BESIDE && !!(orders.matches.length || orders.past.length), scroller = useRef<HTMLDivElement>(null), last = lines.at(-1)?.id;
  const end = () => scroller.current?.scrollTo(0, scroller.current.scrollHeight), onOpen = (order: Order) => nav.showOrder(order), chosen = thread.files.filter((file) => store.filesOf(thread).includes(file.mark));
  useLayoutEffect(end, [last, tab]);
  useEffect(() => { void board.loadPast(thread); }, [thread.id, board.state, board.ordersAllowed]);
  const onLook = (file: FileRef) => setLook({ files: thread.files, at: thread.files.indexOf(file), title: thread.name }), came = (marks: string[] = []) => thread.files.filter((file) => marks.includes(file.mark));
  const tell = (command: DeskCommand) => void store.command(command), at = { thread: thread.id, updatedAt: thread.updatedAt }, shared = thread.sharedAt, canShare = shared !== undefined && store.isAdmin;
  const marks = <><ActionButton name="Mark as read" icon="envelope.open" help="No reply needed. Comes back if the customer writes again." onClick={() => inbox.mark(thread, "read")} />{thread.state !== "alert" && <ActionButton name="Mark as sent" icon="checkmark" help="You already replied somewhere else. Nothing is sent." onClick={() => inbox.mark(thread, "sent")} />}</>;
  const more = (event: MouseEvent) => openMenu(event, menu([{ name: "Open original in browser", disabled: !thread.link, onClick: () => openLink(thread.link) },
    ["ready", "needs"].includes(thread.state) && open && { name: "Mark as sent", onClick: () => inbox.mark(thread, "sent") }, thread.markedSent && { name: "Undo sent mark", onClick: () => inbox.mark(thread, "undo") },
    waitsHere && { name: "Mark as read", onClick: () => inbox.mark(thread, "read") }, state === "closed" && !thread.markedSent && { name: "Restore to inbox", onClick: () => inbox.mark(thread, "undo") },
    ...(canShare ? ["-" as const, ...(shared ? [{ name: "Update shared copy", onClick: () => tell({ type: "share", ...at, on: true }) }, { name: "Stop sharing with team", onClick: () => tell({ type: "share", ...at, on: false }) }] : [{ name: "Share with team…", disabled: !lines.length, onClick: () => setSharing(true) }])] : [])]));
  const tabs = [["Conversation", lines.length], ["Files", thread.files.length + (thread.missingFiles?.length ?? 0)], ["Notes", thread.note || thread.notes ? 1 : 0]] as const, hidden = all ? 0 : Math.max(0, lines.length - LIMITS.messagesShown);
  const chat = <div ref={scroller} class="vs scroll grow rise" style={{ gap: 13, padding: "16px 21px", background: CHAT }}>
    {(!lines.length || lines.length > SHORT) && <H size={13} weight={500} color={C.muted}><T>{lines.length ? plural(lines.length, "saved message") : "No messages saved"}</T><Spacer />{!!lines.length && <Press onClick={end}>Latest ↓</Press>}</H>}
    {!lines.length && !hold && <T color={C.muted} style={{ lineHeight: 1.55 }}>{state === "alert" ? "Open the original notification for details." : thread.summary || "Open the original conversation to view earlier messages."}</T>}
    {hidden > 0 && <Press style={{ justifyContent: "center", padding: 5, fontWeight: 500, color: C.accent }} onClick={() => setAll(true)}>Show {plural(hidden, "earlier message")}</Press>}
    {lines.slice(hidden).map((line) => <article key={line.id} class={`bubble${line.us ? " us" : ""}`}><H gap={7}><T size={13} weight={600} color={line.us ? C.accent : SKY}>{thread.notice ? "Order details" : line.us ? "You" : thread.name}</T><T size={12.5} color={C.muted} wide>{shortDate(line.at, true)}</T>{line.id.startsWith("local:") && <T size={10} color={C.muted}>Marked sent</T>}</H>
      <p class="select">{line.body ? <Linked text={line.body} /> : "Text unavailable. Check the original message."}</p>{!!came(line.files).length && <MessageFiles files={came(line.files)} us={line.us} onLook={onLook} />}</article>)}
    {state === "pending" && <H gap={6} color={ORANGE}><Icon name="clock" size={13} /><T>Check whether Gmail sent your last reply before trying again.</T></H>}</div>;
  return <V grow style={{ height: "100%", position: "relative" }}>
    <V gap={4} pad={[0, 21]} bg={hex(0x0f172a)} style={{ flex: "none" }}><div class="strip" style={{ margin: "0 -21px 9px" }} />
      <H gap={10}><Identity thread={thread} size={38} /><V gap={3}><T size={19} weight={600} lines={1} select>{thread.name}</T><H gap={7}><SourceMark source={thread.source} /><T size={13} color={C.muted} lines={2} help={thread.subject}>{thread.subject}</T></H></V><Spacer />
        <MiniButton icon="chevron.up" label="Previous conversation  Ctrl+↑" onClick={() => inbox.step(-1)} /><MiniButton icon="chevron.down" label="Next conversation  Ctrl+↓" onClick={() => inbox.step(1)} /><MiniButton icon={pinned ? "pin.fill" : "pin"} label={pinned ? "Unpin" : "Pin"} active={pinned} onClick={() => inbox.pin(thread)} /><MiniButton icon="ellipsis" label="More" active onClick={more} size={16} /></H>
      <H gap={17}>{tabs.map(([name, count]) => <button type="button" key={name} class={`tab${tab === name ? " on" : ""}`} onClick={() => inbox.set({ tab: name })}>{name}{count > 0 && <small>{count}</small>}{tab === name && <Glide group="tab" class="tab-line" stretch />}</button>)}<Spacer />
        {shared && <H gap={6} color={C.muted}><Icon name="person.2" size={13} /><T size={13} weight={500} wide>{(lines.at(-1)?.at ?? "") > shared ? "Shared, not up to date" : "Shared with team"}</T></H>}
        {mac.tasks && <Press style={{ gap: 6, color: C.accent, fontWeight: 500, flex: "none" }} onClick={() => (tasks.length ? nav.go("tasks") : setEditing(true))}><Icon name="checklist" size={13} />{tasks.length ? `Tasks (${tasks.length})` : "Add task"}</Press>}</H></V>
    {hold && <div style={{ padding: "9px 21px", background: hex(0xffbf70, 0.1), flex: "none" }}><HoldNotice reason={hold.reason} /></div>}<HRule />
    {tab === "Conversation" ? <>{thread.shipment && <><ShipmentView thread={thread} canDraft={open && !!thread.reply && !(old && old !== draft)} /><HRule /></>}
      {beside ? <H grow align="stretch" style={{ minHeight: 170 }}>{chat}<VRule /><div class="rise" style={{ width: PANEL_WIDTH, flex: "none", display: "flex" }}><OrderPanel matches={orders.matches} past={orders.past} onOpen={onOpen} /></div></H>
        : <>{orders.primary ? <><OrderStrip matches={orders.matches} past={orders.past} primary={orders.primary} onOpen={onOpen} /><HRule /></> : !thread.notice && <H gap={6} pad={[6, 21]} color={C.muted} style={{ flex: "none" }}><Icon name="shippingbox" size={12} /><T size={12.5}>{orders.none}</T></H>}{chat}</>}
      {state === "sending" ? <SendProgress thread={thread} /> : open && thread.reply ? <Composer thread={thread} width={width} chosen={chosen} marks={marks} onLook={onLook} onEmail={() => setEmail("send")} onReset={() => setReset(true)} onNotes={() => inbox.set({ tab: "Notes" })} />
        : <H gap={13} pad={[0, 19]} h={58} style={{ flex: "none" }}><StateChip state={state} />{thread.markedSent && <T size={10} color={C.muted}>Marked by you</T>}{(thread.markedSent || state === "closed") && <Press style={{ color: C.accent, fontWeight: 500 }} onClick={() => inbox.mark(thread, "undo")}>{thread.markedSent ? "Undo" : "Restore to inbox"}</Press>}<Spacer />{waitsHere && marks}
          {state === "pending" && store.canSend ? <ActionButton name="Check sent mail" icon="arrow.clockwise" primary onClick={() => setEmail("check")} /> : <ActionButton name={/etsy\.com/.test(thread.link) ? "View Etsy conversation" : thread.source === "Gmail" || thread.source === "Shopify" ? "View original email" : "View notification"} icon="arrow.up.right" disabled={!thread.link} onClick={() => openLink(thread.link)} />}</H>}</>
      : <V key={tab} class="rise" scroll grow gap={17} pad={22}>{tab === "Files" ? <Files thread={thread} going={open ? chosen : []} onLook={onLook} /> : <Notes thread={thread} old={open && old !== draft ? old : ""} />}</V>}
    {look && <FileViewer look={look} onClose={() => setLook(null)} />}{email && <GmailReview thread={thread} files={chosen} checking={email === "check"} onClose={() => setEmail("")} />}{editing && <TaskEditor thread={thread} onClose={() => setEditing(false)} />}
    {sharing && <Confirm title="Share this conversation with your team?" text="Employees with Shared conversations turned on will see its messages in the dashboard. Your notes, draft, and files stay private. New messages aren’t added until you update it." action="Share" onYes={() => tell({ type: "share", ...at, on: true })} onClose={() => setSharing(false)} />}
    {reset && <Confirm title="Discard your edits to this reply?" action="Restore saved draft" danger onYes={() => store.reset(thread)} onClose={() => setReset(false)} />}</V>;
}
function Files({ thread, going, onLook }: { thread: Thread; going: FileRef[]; onLook: (file: FileRef) => void }) {
  const named = (us: boolean) => { const marks = new Set(thread.messages.filter((line) => line.us === us).flatMap((line) => line.files ?? [])); return thread.files.filter((file) => marks.has(file.mark)); }, received = named(false), sent = named(true), shown = new Set([...going, ...received, ...sent]);
  const group = (title: string, files: FileRef[]) => !!files.length && <Fragment key={title}><Tiny>{title}</Tiny><div class="attachments">{files.map((file) => <AttachmentCard key={file.id} file={file} onClick={() => onLook(file)} />)}</div></Fragment>;
  if (!thread.files.length && !thread.missingFiles?.length) return <T color={C.muted}>No files saved for this conversation.</T>;
  return <>{group("Goes with this reply", going)}{group(`From ${thread.name}`, received)}{group("You sent", sent)}{group(shown.size ? "Other saved files" : "Saved files", thread.files.filter((file) => !shown.has(file)))}{thread.missingFiles?.map((name) => <H gap={7} key={name} color={C.muted}><Icon name="exclamationmark.triangle" size={13} />{name}</H>)}</>;
}
function Notes({ thread, old }: { thread: Thread; old: string }) {
  const [note, setNote] = useState(thread.note), before = useRef(thread.note), latest = useRef(note), live = useRef(thread), PAUSE_MS = 900;
  latest.current = note; live.current = thread;
  const save = () => { const words = latest.current; if (words === before.current) return; const was = before.current; before.current = words; void store.tell("note", live.current, { note: words, before: was }); };
  useEffect(() => { const timer = setTimeout(save, PAUSE_MS); return () => clearTimeout(timer); }, [note]);
  useEffect(() => save, []);
  const text = (words: string) => <T select style={{ whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{words}</T>;
  return <>{thread.summary && <><Tiny>What’s happening</Tiny>{text(thread.summary)}</>}{thread.notes && <><Tiny>Details</Tiny>{text(thread.notes)}</>}{old && <><Tiny>Previous draft</Tiny>{text(old)}<H><Button onClick={() => { store.write(thread, old); inbox.set({ tab: "Conversation" }); }}>Use this version</Button></H></>}
    <Tiny>Private notes</Tiny><Area label="Private notes" placeholder="" value={note} onInput={setNote} min={142} max={420} style={{ padding: 11, fontSize: 14.5, background: C.tile, borderRadius: 9, boxShadow: "none" }} /><H gap={6} color={C.muted}><Icon name="lock" size={13} /><T>{store.isAdmin ? "Saved on your Mac only" : "Saved on the shop’s Mac. Everyone with Inbox can read and change these."}</T></H></>;
}

const MENTION = (() => { const things = "(?:layouts?|mock-?ups?|render(?:ing)?s?|designs?|versions?|options?|files?|photos?|pictures?|images?)\\b"; return new RegExp(`(?<!\\byou )\\battach(?:ed|ments?)\\b|\\b(?:I|we)(?:[’']ve)? (?:just )?(?:made|put together|created|prepared|finished|updated)\\b[^.!?\\n]{0,60}\\b${things}|\\bhere(?:[’']s| is| are)\\b[^.!?\\n]{0,60}\\b${things}`, "i"); })();
function Composer({ thread, width, chosen, marks, onLook, onEmail, onReset, onNotes }: { thread: Thread; width: number; chosen: FileRef[]; marks: preact.ComponentChildren; onLook: (file: FileRef) => void; onEmail: () => void; onReset: () => void; onNotes: () => void }) {
  const [asking, setAsking] = useState<{ at: DOMRect; request: string } | null>(null), [managing, setManaging] = useState<string | null>(null), [big, setBig] = useState(false), [writing, setWriting] = useState(false), [cut, setCut] = useState(false), area = useRef<HTMLTextAreaElement>(null), codex = useRef<HTMLButtonElement>(null);
  const draft = store.draftOf(thread), old = store.oldDraftOf(thread), earlier = !!old && old !== draft, roomy = width >= ROOMY, gap = gapIn(draft), has = !!draft.trim(), hold = holdOf(thread), etsy = thread.reply === "etsy", send = store.sendOf(thread), edited = thread.edited ?? draft !== thread.draft;
  const revising = !!thread.revising || store.waitingFor("rewrite", thread.id), trouble = send && (send.state === "failed" || (send.state === "done" && send.answer && !send.answer.ok)) ? send.answer?.message : thread.problem, canSave = store.desk?.canSave !== false;
  const can = !hold && has && !gap && draft.length <= LIMITS.reply && !earlier && !revising && canSave && !store.unpaired, at = { thread: thread.id, updatedAt: thread.updatedAt }, newer = thread.revising !== undefined;
  /** The conversation keeps some height above a long reply. */
  const most = big ? "calc(100vh - 326px)" : "calc(100vh - 474px)";
  useLayoutEffect(() => { const box = area.current; if (!box) return; box.style.height = "0"; const full = box.scrollHeight; box.style.height = `${Math.max(66, full)}px`; setCut(full > box.clientHeight + 2); }, [draft, big, width]);
  const ask = (request: string) => { setAsking(null); area.current?.blur(); if (newer) void store.command({ type: "rewrite", ...at, request, draft }, true); else void store.ask("revise", thread, { request, draft }).then((one) => store.answer(one)).then((answer) => { if (answer.ok) store.write(thread, answer.reply ?? draft); else store.say(answer.message ?? "Codex couldn’t finish. Try again."); }); };
  const again = (request: string) => codex.current && setAsking({ at: codex.current.getBoundingClientRect(), request });
  const pick = (event: MouseEvent) => openMenu(event, thread.files.map((file) => ({ name: file.name, checked: chosen.includes(file), onClick: () => { store.pick(thread, file.mark); store.savePick(thread); } })), "top");
  const saved = (event: MouseEvent) => openMenu(event, menu([...(store.desk?.savedReplies ?? []).map((one) => ({ name: one.title, onClick: () => store.write(thread, mergeReply(one.text, draft, thread.name)) })), ...(newer ? ["-" as const, { name: "Save this reply…", disabled: !has, onClick: () => { setManaging(""); void store.command({ type: "saved.add", text: draft }); } }, { name: "Edit saved replies…", onClick: () => setManaging(store.desk?.savedReplies[0]?.id ?? "") }] : [])]), "top");
  const chip = (color: string, tint: string) => ({ gap: 5, padding: "6px 9px", borderRadius: 7, fontWeight: 600, color, background: tint, flex: "none" });
  return <V gap={9} pad={[4, 16, 15, 16]} bg={CHAT} style={{ flex: "none" }}>
    {earlier && <H gap={8}><T color={ORANGE}>New activity. Your earlier draft is in Notes.</T><Spacer /><Button onClick={onNotes}>Review</Button><Button onClick={onReset}>Discard</Button></H>}
    <V gap={7} pad={[7, 14, 12, 14]} r={13} class={`composer${writing ? " on" : ""}`}>
      <H gap={6}><Icon name="square.and.pencil" size={13} color={C.accent} /><T size={14} weight={600} lines={1}>Reply to {thread.name}</T><Spacer />{edited && has ? <><T color={C.muted} wide>{store.drafts[thread.id] ? "Saving…" : "Saved"}</T><Press disabled={revising} style={{ color: C.accent, flex: "none" }} onClick={onReset}>Reset</Press></> : has && <T color={C.muted} wide>Unsent</T>}
        {roomy && thread.urgency && <UrgentChip urgency={thread.urgency} />}<Press label="Saved replies" help="Saved replies: drop in an answer you use often" disabled={earlier || revising || !canSave} style={chip(hex(0x89e7c7), hex(0x62e3bf, 0.12))} onClick={saved}><Icon name="text.badge.plus" size={13} />{roomy && "Saved replies"}</Press>
        <button ref={codex} type="button" class="press lights" title={CODEX_HELP} disabled={earlier || revising || !canSave || draft.length > LIMITS.codexDraft} style={chip(hex(0xd2bcff), hex(0xad87fa, 0.14))} onClick={() => again("")}><Icon name="sparkles" size={13} />Edit</button>{(cut || big) && <MiniButton icon={big ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right"} label={big ? "Show more of the conversation" : "Show more of the reply"} onClick={() => setBig(!big)} />}</H>
      {revising ? <H gap={8} weight={500}><Spinner size={13} /><T color={hex(0xd2bcff)} lines={1}>{thread.revising === "again" ? "The connection dropped. Trying again…" : thread.revising === "asking" ? "Asking the Messages chat for a missing fact…" : "Codex is writing the new version…"}</T><Spacer />{newer && <Press style={{ color: C.accent }} onClick={() => void store.command({ type: "rewrite.stop", ...at })}>Cancel</Press>}</H> : <>
        {thread.revisionProblem && <H gap={10} weight={500} align="baseline"><T color={ORANGE}>{thread.revisionProblem}</T><Spacer /><Press style={{ color: C.accent, flex: "none" }} onClick={() => again(thread.revisionRequest ?? "")}>Try again</Press><Press label="Dismiss" style={{ color: C.muted }} onClick={() => void store.command({ type: "rewrite.forget", ...at })}><Icon name="xmark" size={12} /></Press></H>}
        {(thread.older || thread.newer) && <H gap={14} weight={500} color={C.accent}>{thread.older && <Press style={{ gap: 5 }} onClick={() => void store.command({ type: "version", ...at, by: -1, draft })}><Icon name="arrow.uturn.backward" size={12} />Older version</Press>}{thread.newer && <Press style={{ gap: 5 }} onClick={() => void store.command({ type: "version", ...at, by: 1, draft })}><Icon name="arrow.uturn.forward" size={12} />Newer version</Press>}</H>}</>}
      <textarea ref={area} class="plain-field scroll" aria-label={`Reply to ${thread.name}`} disabled={earlier || revising || !canSave} value={draft} style={{ fontSize: 15, lineHeight: 1.52, padding: "0 3px", minHeight: 66, maxHeight: `max(66px, ${most})`, opacity: revising ? 0.45 : 1 }} onFocus={() => setWriting(true)} onBlur={() => setWriting(false)} onInput={(event) => store.write(thread, event.currentTarget.value)} />
      {gap && <H gap={6} color={ORANGE}><Icon name="pencil.line" size={13} /><T weight={500} lines={1}>Fill in {gap} before sending.</T></H>}
      {chosen.length ? <AttachedFiles files={chosen} onLook={onLook} onRemove={(file) => { store.pick(thread, file.mark); store.savePick(thread); }} /> : !!thread.files.length && MENTION.test(draft) && <H gap={6} color={ORANGE}><Icon name="paperclip" size={13} /><T weight={500} lines={1}>This reply mentions files, but nothing is attached.</T></H>}
      {!has && !revising && thread.summary && !hold && <T color={C.muted} lines={2} help={thread.summary}>No draft yet. {thread.summary}</T>}{trouble && <H gap={6} color={ORANGE} align="start"><Icon name="exclamationmark.circle" size={13} style={{ marginTop: 1 }} /><T weight={500}>{trouble}</T></H>}
      <H gap={9}>{thread.files.length ? <><button type="button" class="sys" title="Attach a saved file" onClick={pick}><H gap={5}><Icon name="paperclip" size={12} color={C.accent} />{roomy ? (chosen.length ? `${chosen.length} attached` : "Attach saved file") : chosen.length || ""}<Icon name="chevron.down" size={9} style={{ marginLeft: 6 }} /></H></button>{!chosen.length && roomy && <T size={12.5} color={C.muted} lines={1}>No file goes with this reply</T>}</>
        : <T size={10} color={C.muted} lines={1}>{etsy ? `Goes to ${thread.name} on Etsy.` : "Check the recipient before sending."}</T>}<Spacer min={4} />{marks}
        {!store.canSend ? <T size={12.5} color={C.muted} lines={1}>Sending is off for your login</T> : etsy ? <ActionButton primary icon="paperplane.fill" disabled={!can} name={!chosen.length || !roomy ? "Send" : chosen.length === 1 ? "Send with 1 file" : `Send with ${chosen.length} files`} onClick={() => { area.current?.blur(); void store.send(thread, draft, chosen.map((file) => file.mark)); }} /> : <ActionButton primary icon="arrow.right" name="Review and send" disabled={!can} onClick={onEmail} />}</H></V>
    {asking && <AskCodex at={asking.at} empty={!has} request={asking.request} onAsk={ask} onClose={() => setAsking(null)} />}{managing !== null && <SavedRepliesSheet start={managing} onClose={() => setManaging(null)} />}</V>;
}
/** Takes the reply box's place while a reply is on its way. */
function SendProgress({ thread }: { thread: Thread }) {
  const [denying, setDenying] = useState(false), send = store.sendOf(thread), moving = ["saving", "waiting", "taken"].includes(send?.state ?? ""), parked = send?.state === "waiting" && !store.macAwake, unsure = send?.state === "saving" && store.offline, stopping = store.stopping(thread) || thread.step === "stopping", check = thread.step === "check" && !moving;
  const can = !stopping && !check && (send?.state === "waiting" || (send?.type === "send" && send.state === "taken") || (!moving && !!thread.stop)), files = thread.files.filter((file) => (send?.files ?? thread.attach ?? []).includes(file.mark));
  const title = unsure ? "Not confirmed yet. The app checks whether this went out when you’re back online." : stopping ? "Canceling. Your Mac will say if it stopped in time." : parked ? "Waiting for your Mac to wake up. It sends by itself then." : thread.sending || "Sending…";
  return <div style={{ padding: "4px 16px 15px", background: CHAT, flex: "none" }}><V gap={11} pad={14} r={13} class="composer"><H gap={10}>{check ? <Icon name="questionmark.circle" size={15} color={ORANGE} /> : parked ? <Icon name="pause.circle" size={15} color={C.amber} /> : <Spinner />}<T size={14.5} weight={600}>{store.words(title)}</T><Spacer min={6} />{can && store.canSend && <Button onClick={() => void store.cancel(thread)}>Cancel</Button>}</H>
    {check && <H gap={9}><Button onClick={() => openLink(thread.link)}>Open the conversation</Button>{store.canSend && <><Button onClick={() => void store.command({ type: "settle", thread: thread.id, sent: true })}>It was sent</Button><Button onClick={() => setDenying(true)}>It wasn’t sent</Button></>}</H>}
    <T size={14} color={C.muted} lines={3} style={{ lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{send?.body ?? store.draftOf(thread)}</T>{!!files.length && <H gap={6} color={C.good}><Icon name="paperclip" size={13} /><T weight={500} lines={2}>With {files.map((file) => file.name).join(", ")}</T></H>}</V>
    {denying && <Confirm title="Are you sure it isn’t on Etsy?" text="Check the conversation first. This lets you send the reply again." action="It isn’t there" onYes={() => void store.command({ type: "settle", thread: thread.id, sent: false })} onClose={() => setDenying(false)} />}</div>;
}
