// Every open custom order with all that's known about it, and a place to ask GPT about it or change it. The Mac app's CustomOrdersView.
import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { board } from "./board.ts";
import { days } from "./days.ts";
import type { CustomChange, CustomField, CustomFile, CustomOrder, CustomTurn } from "./desk-types.ts";
import { FileViewer, usePicture, type Look } from "./files-view.tsx";
import { shortDate } from "./inbox-parts.tsx";
import { ActionButton, Area, Button, C, fade, H, hex, HRule, menu, Middle, MiniButton, openMenu, PillButton, placeOf, Popover, Press, SearchField, Sheet, Spacer, Spinner, Symbol as Icon, T, Tiny, useKey, V, VRule, white } from "./kit.tsx";
import { mac } from "./mac-data.ts";
import { useModel, useOnShow } from "./model.ts";
import { openLink } from "./native.ts";
import { atSignOut, nav } from "./nav.ts";
import { DesignPhoto, OrderPhoto } from "./order-parts.tsx";
import { active, artwork, catalogPhoto, customer, dueKey, dueLabel, matches, stageOf, type Order } from "./orders.ts";
import { inbox } from "./shelves.ts";
import { store, type FileRef } from "./store.ts";
import { NeedsMac } from "./tasks-view.tsx";

const LIST_WIDTH = 258, ADD_LIMIT = 40, PICTURE = 210, THUMB = 92, FIRST_FILES = 10, TALK_LINES = 3, ANSWER_HEIGHT = 300, MAX_QUESTION = 1000, PAGE_WIDTH = 980;
const PINK = hex(0xff9fbf), VIOLET = hex(0xd8b4fe), PAUSED = hex(0xffd29a), ORANGE = hex(0xff9f0a);
const day = (key: string) => (days.valid(key) ? days.label(key, { month: "short", day: "numeric", year: "numeric" }) : key);
const refOf = (file: CustomFile): FileRef | null => (file.file && file.kind !== "other" ? { id: file.file, name: file.name, kind: file.kind, mark: file.file } : null);
/** The dashboard's own order. The Mac's copy fills in while the dashboard is loading. */
const orderOf = (one: CustomOrder) => board.orders.find((order) => order.id === one.id);
const isLate = (order?: Order) => !!order && !order.onHold && (dueKey(order) || "9") < days.today();
let chosen = "";

const Frame = ({ w, h, children }: { w: number; h: number; children: ComponentChildren }) => <span class="picture" style={{ width: w, height: h }}>{children}</span>;
/** A picture from the shops' own servers. */
function WebPicture({ url, w, h, fit, order }: { url?: string; w: number; h: number; fit?: boolean; order?: Order }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return <Frame w={w} h={h}>{url && !failed ? <img src={url} alt="" draggable={false} referrerpolicy="no-referrer" style={{ objectFit: fit ? "contain" : "cover" }} onError={() => setFailed(true)} /> : !url && order && catalogPhoto(order) ? <DesignPhoto order={order} /> : <Icon name={url ? "photo" : "paintpalette"} size={13} color={C.quiet} />}</Frame>;
}
function MacPicture({ file }: { file: FileRef }) { const { url } = usePicture(file); return <Frame w={THUMB + 18} h={THUMB}>{url ? <img src={url} alt="" draggable={false} style={{ objectFit: "cover" }} /> : <Icon name={file.kind === "pdf" ? "doc.text" : "photo"} size={13} color={C.quiet} />}</Frame>; }

export function CustomOrdersView({ onSetup }: { onSetup: () => void }) {
  useModel(mac, store, board);
  const [search, setSearch] = useState(""), [, turn] = useState(0), [adding, setAdding] = useState<DOMRect | null>(null), all = mac.customs, words = search.trim().toLowerCase();
  useOnShow(() => { if (mac.customDesk) void store.command({ type: "custom.gather", on: false }, true); });
  if (!mac.customDesk) return <NeedsMac name="Custom orders" icon="paintpalette" onSetup={onSetup} />;
  const pick = (id: string) => { chosen = id; turn((now) => now + 1); };
  const listed = words ? all.filter((one) => { const order = orderOf(one); return order ? matches(order, search) : `${one.customer} ${one.artwork}`.toLowerCase().includes(words); }) : all, shown = all.find((one) => one.id === chosen) ?? listed[0], here = new Set(all.map((one) => one.id));
  const others = adding ? board.orders.filter((one) => active(one) && !here.has(one.id) && matches(one, search)).sort((a, b) => customer(a).localeCompare(customer(b))).slice(0, ADD_LIMIT) : [];
  return <H align="stretch" h="100%" bg={C.page}><V gap={11} w={LIST_WIDTH} bg={C.panel} pad={[0, 13]} style={{ flex: "none" }}><div class="strip" /><H pad={[21, 0, 0, 0]} style={{ marginTop: -11 }}><T size={21} weight={700} lines={1}>Custom orders</T><Spacer min={4} />
      <Press help="Add an order that isn’t here" label="Add an order to this page" style={{ width: 28, height: 28, justifyContent: "center", borderRadius: "50%", background: C.tile, color: C.accent }} onClick={(event) => setAdding(placeOf(event))}><Icon name="plus" size={14} /></Press></H>
      <SearchField label="Search" value={search} onInput={setSearch} h={33} /><V gap={7} scroll grow class="quiet-scroll" pad={[0, 0, 14, 0]}>{listed.map((one) => <Row key={one.id} one={one} on={one.id === shown?.id} onClick={() => pick(one.id)} />)}</V></V><VRule />
    {shown ? <CustomPage key={shown.id} one={shown} /> : <V grow align="center" justify="center" gap={9}><Icon name="paintpalette" size={28} color={PINK} /><T size={16} weight={600}>{all.length ? "No matches" : board.state === "loading" ? "Loading orders…" : board.state === "failed" && !board.orders.length ? "Can’t reach the dashboard" : "No open custom orders"}</T></V>}
    {adding && <Popover at={adding} onClose={() => setAdding(null)} w={270} h={330}><V gap={8} pad={14} h="100%"><T size={14} weight={600}>Add an order to this page</T><V gap={2} scroll grow>{others.map((order) => <Press key={order.id} class="plain-row" onClick={() => { setAdding(null); chosen = order.id; void store.command({ type: "custom.list", order: order.id, on: true }); }}><V gap={1}><T size={13.5} weight={500}>{customer(order)}</T><T size={12} color={C.muted}>{artwork(order)}</T></V></Press>)}</V></V></Popover>}</H>;
}
function Row({ one, on, onClick }: { one: CustomOrder; on: boolean; onClick: () => void }) {
  const order = orderOf(one), late = isLate(order), due = order ? dueLabel(order) : "";
  return <button type="button" class={`custom-row${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}><WebPicture url={one.pictures[0]} w={46} h={46} order={order} /><V gap={3} grow><T size={14} weight={600} lines={1}>{(order && customer(order)) || one.customer || "Unnamed order"}</T><T size={12} color={C.muted} lines={1}>{order ? artwork(order) : one.artwork}</T>
    <H gap={6} size={11.5} weight={500}>{order && <T color={late ? C.rose : C.quiet}>{order.onHold ? "Paused" : !due ? "No due date" : `${late ? "Late · " : "Due "}${due}`}</T>}{one.flags > 0 && <H gap={5} color={ORANGE} help="Needs an answer"><Icon name="exclamationmark.circle.fill" size={11.5} />{one.flags}</H>}</H></V></button>;
}
const Tag = ({ tint, children }: { tint: string; children: ComponentChildren }) => <T size={12} weight={600} color={tint} wide style={{ whiteSpace: "nowrap", padding: "4px 9px", borderRadius: 99, background: fade(tint, 0.13) }}>{children}</T>;
const Tile = ({ picture, name, detail, onClick }: { picture: ComponentChildren; name: string; detail: string; onClick?: () => void }) => <Press help={onClick ? name : store.words(`${name}\nOpen it on your Mac.`)} disabled={!onClick} class="file-tile" style={{ width: THUMB + 18 }} onClick={onClick}><V gap={3} style={{ width: "100%" }}>{picture}<Middle size={11.5}>{name}</Middle>{detail && <T size={10.5} color={C.quiet} lines={2} style={{ whiteSpace: "pre-line" }}>{detail}</T>}</V></Press>;

/** One order. */
function CustomPage({ one }: { one: CustomOrder }) {
  const order = orderOf(one), desk = mac.customDesk!, late = isLate(order), due = order ? dueLabel(order) : "", [look, setLook] = useState<Look | null>(null), [web, setWeb] = useState(-1), [every, setEvery] = useState(false);
  const linked = one.pictures.slice(1), files = every ? one.files : one.files.slice(0, FIRST_FILES), shareable = one.files.flatMap((file) => refOf(file) ?? []), name = (order && customer(order)) || one.customer || "Unnamed order";
  const block = { userSelect: "text" } as const, put = (on: boolean) => void store.command({ type: "custom.list", order: one.id, on });
  return <V grow><div class="strip" /><div class="scroll grow"><V gap={21} pad={23} maxW={PAGE_WIDTH} style={{ margin: "0 auto" }}>
    <H gap={13} align="start">{order && <OrderPhoto order={order} size={46} />}<V gap={7}><T size={23} weight={700} select>{name}</T><H gap={7} wrap>{order && <Tag tint={C.peach}>{stageOf(order) ?? order.status ?? "No status"}</Tag>}{order?.onHold ? <Tag tint={PAUSED}>Due date paused</Tag> : due && <Tag tint={late ? C.rose : C.link}>{late ? "Late · due " : "Due "}{due}</Tag>}{one.reasons.map((reason) => <Tag key={reason} tint={VIOLET}>{reason}</Tag>)}</H></V><Spacer min={8} />
      {order && <ActionButton name="Dashboard" icon="arrow.up.right" help="Open this order on the dashboard" onClick={() => nav.showOrder(order)} />}<MiniButton icon="ellipsis" label="More" active onClick={(event) => openMenu(event, menu([{ name: one.byHand || !one.reasons.length ? "Remove from this page" : "This isn’t a custom order", onClick: () => put(false) }, { name: "Check for new files", disabled: desk.gathering, onClick: () => void store.command({ type: "custom.gather", on: true }) }, store.sees("inbox") && !!one.turns.length && { name: "Clear questions and answers", onClick: () => void store.command({ type: "custom.clear", order: one.id }) }]))} /></H>
    {!!one.needs.length && <V gap={11} pad={15} r={12} bg={fade(ORANGE, 0.08)} border={fade(ORANGE, 0.25)}><Tiny>Needs an answer</Tiny>{one.needs.map((need, at) => { const point = <H gap={9} align="start"><i class="dot" style={{ width: 6, height: 6, marginTop: 6, background: ORANGE }} /><V gap={3}><T size={14} select={!need.task}>{need.text}</T>{need.source && <T size={12} color={C.quiet}>{need.source}</T>}</V></H>; return need.task && store.sees("tasks") ? <Press key={at} help="Open Tasks" onClick={() => nav.go("tasks")}>{point}</Press> : <div key={at}>{point}</div>; })}</V>}
    <H gap={21} align="start"><V gap={10} grow>{one.facts.map((fact) => <H key={fact.label} gap={12} align="start"><T size={13} color={C.quiet} wide style={{ width: 108, paddingTop: 1 }}>{fact.label}</T><V gap={2}><T size={14} weight={500} color={fact.text ? undefined : C.amber} select style={{ whiteSpace: "pre-wrap" }}>{fact.text || "Not recorded"}</T>{fact.text && fact.source && <T size={11.5} color={C.quiet}>{fact.source}</T>}</V></H>)}
        {desk.gathering && !one.files.length && <H gap={7} size={13} color={C.muted}><Spinner />Looking through saved files…</H>}{desk.fileProblem && <T size={13} color={ORANGE}>{desk.fileProblem}</T>}</V>
      {one.pictures[0] && <V gap={7}><Tiny>Linked picture</Tiny><Press help="Picture linked from the order. Click to enlarge." onClick={() => setWeb(0)}><WebPicture url={one.pictures[0]} w={PICTURE * 1.2} h={PICTURE} fit /></Press></V>}</H>
    {(!!one.crewLines.length || one.notes) && <V gap={9} pad={15} r={12} bg={fade(C.tile, 0.6)} style={block}><Tiny>Crew instructions and notes</Tiny>{one.crewLines.map((line) => <T key={line} size={14}>{line}</T>)}{one.notes && <T size={13.5} color={C.muted} style={{ whiteSpace: "pre-wrap" }}>{one.notes}</T>}</V>}
    {one.paints && <V gap={9}><Tiny>Saved paint plan</Tiny><T size={12} color={C.amber}>{one.paints.source}</T><div class="paint-grid">{one.paints.colors.map((paint, at) => <H key={at} gap={9} help={paint.note}><i style={{ flex: "none", width: 30, height: 30, borderRadius: 6, background: /^#[0-9a-f]{6}$/i.test(paint.hex) ? paint.hex : "transparent", boxShadow: `inset 0 0 0 1px ${white(0.2)}` }} /><V gap={1}><T size={13} weight={500} lines={1}>{paint.name}</T><T size={11.5} color={C.quiet} lines={1}>{paint.detail}</T></V></H>)}</div></V>}
    {(!!one.files.length || !!linked.length) && <V gap={9}><Tiny>Saved design files</Tiny><T size={12} color={C.quiet}>Newest first. These can include drafts the customer didn’t approve.</T><div class="file-grid">{linked.map((url, at) => <Tile key={url} name="Linked picture" detail="" picture={<WebPicture url={url} w={THUMB + 18} h={THUMB} />} onClick={() => setWeb(at + 1)} />)}
      {files.map((file, at) => { const ref = refOf(file); return <Tile key={file.file || `${file.name}${at}`} name={file.name} detail={file.detail} picture={ref ? <MacPicture file={ref} /> : <Frame w={THUMB + 18} h={THUMB}><Icon name="doc" size={13} color={C.quiet} /></Frame>} onClick={ref ? () => setLook({ files: shareable, at: Math.max(0, shareable.findIndex((next) => next.id === ref.id)), title: name }) : undefined} />; })}</div>
      {one.files.length > FIRST_FILES && <Press style={{ color: C.accent, fontSize: 13, fontWeight: 500, alignSelf: "flex-start" }} onClick={() => setEvery(!every)}>{every ? "Show fewer" : `Show all ${one.files.length}`}</Press>}</V>}
    {store.sees("inbox") && <V gap={10}><Tiny>Conversation</Tiny>{!one.threads.length && !one.summaries.length && <T size={13.5} color={C.amber}>No conversation found for this order.</T>}{one.summaries.map((summary, at) => <V key={at} gap={5} style={block}><T size={13.5}>{summary.text}</T>{summary.next && <T size={13} color={C.amber}>Next: {summary.next}</T>}</V>)}
      {one.threads.map(({ thread, verified }) => { const talk = store.threads.find((next) => next.id === thread); return talk && <Press key={thread} class="talk-card" onClick={() => { inbox.jump(talk.id); nav.go("inbox"); }}><V gap={8} style={{ width: "100%" }}><H gap={7}><T size={14} weight={600} lines={1}>{talk.subject}</T>{!verified && <T size={11.5} color={C.amber} wide>Same name only</T>}<Spacer /><T size={13} weight={500} color={C.accent}>Open</T></H>
        {talk.messages.slice(-TALK_LINES).map((line) => <H key={line.id} gap={8} align="start"><T size={12.5} weight={600} wide lines={1} color={line.us ? C.quiet : C.link} style={{ width: 66 }}>{line.us ? "You" : talk.name.split(" ")[0] || "Customer"}</T><T size={13} color={C.muted} lines={2}>{line.body}</T><Spacer min={4} /><T size={11.5} color={C.quiet} wide>{shortDate(line.at)}</T></H>)}</V></Press>; })}</V>}</V></div>
    {store.sees("inbox") && <><HRule /><div style={{ background: C.panel }}><V gap={11} pad={[14, 23]} maxW={PAGE_WIDTH} style={{ margin: "0 auto" }}><Answer one={one} /><Composer one={one} /></V></div></>}
    {look && <FileViewer look={look} onClose={() => setLook(null)} />}{web >= 0 && <WebViewer pictures={one.pictures} at={web} onClose={() => setWeb(-1)} />}</V>;
}
function Answer({ one }: { one: CustomOrder }) {
  const last = one.turns[one.turns.length - 1], desk = mac.customDesk!, busy = one.asking || desk.asking === one.id || store.waitingFor("custom.ask", one.id);
  return <>{one.problem && <T size={13} color={ORANGE}>{one.problem}</T>}{busy ? <H gap={8} size={13.5} color={C.muted}><Spinner />GPT is reading this order…</H> : last && <V gap={10} scroll maxH={ANSWER_HEIGHT}><T size={12.5} weight={500} color={C.quiet} lines={2}>{last.question === desk.fill ? "Fill in what’s missing" : last.question}</T><T size={14} select style={{ lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{last.answer}</T>{!!last.changes.length && <Offer key={last.id} one={one} turn={last} />}</V>}</>;
}
/** The changes GPT suggests. Nothing changes until the picked ones are confirmed here. */
function Offer({ one, turn }: { one: CustomOrder; turn: CustomTurn }) {
  const [picked, setPicked] = useState(() => new Set<CustomField>(turn.changes.map((change) => change.field))), [sending, setSending] = useState(false), live = turn.state === "offered", busy = sending || mac.customDesk!.applying;
  const shared = turn.changes.some((change) => change.shared && (picked.has(change.field) || !live)), flip = (field: CustomField) => { const next = new Set(picked); if (!next.delete(field)) next.add(field); setPicked(next); };
  const run = async (type: "custom.apply" | "custom.undo" | "custom.decline") => { if (busy) return; setSending(true); try { await store.command(type === "custom.apply" ? { type, order: one.id, turn: turn.id, fields: turn.changes.map((change) => change.field).filter((field) => picked.has(field)) } : { type, order: one.id, turn: turn.id }); } finally { setSending(false); } };
  return <V gap={10} pad={13} r={11} bg={fade(C.accent, 0.07)} border={fade(C.accent, 0.22)} style={{ flex: "none" }}>{turn.changes.map((change) => <H key={change.field} gap={9} align="start">{live && <Press label={`Include ${change.name}`} on={picked.has(change.field)} style={{ flex: "none", color: picked.has(change.field) ? C.accent : C.muted }} onClick={() => flip(change.field)}><Icon name={picked.has(change.field) ? "checkmark.square.fill" : "square"} size={15} /></Press>}
      <V gap={3}><H gap={7}><T size={13} weight={600}>{change.name}</T><T size={11} color={change.shared ? C.peach : C.quiet}>{change.shared ? "Dashboard" : "Only on this page"}</T></H><Difference change={change} />{live && change.why && <T size={12} color={C.quiet}>{change.why}</T>}</V></H>)}
    <H gap={9} size={13} weight={500}>{live ? <><PillButton name={shared ? "Change the order" : "Save"} icon="checkmark" primary disabled={!picked.size || busy} onClick={() => void run("custom.apply")} /><Press disabled={busy} style={{ color: C.muted }} onClick={() => void run("custom.decline")}>Don’t change</Press>{shared && <T color={C.quiet}>The crew sees dashboard changes.</T>}</>
      : turn.state === "applied" ? <><H gap={6} color={C.good}><Icon name="checkmark.circle.fill" size={13} />Changed</H><Press disabled={busy} style={{ color: C.accent }} onClick={() => void run("custom.undo")}>Undo</Press></> : turn.state === "undone" ? <T color={C.quiet}>Undone</T> : turn.state === "declined" && <T color={C.quiet}>Not changed</T>}{busy && <Spinner />}</H></V>;
}
const SHORT: CustomField[] = ["due", "design", "size", "orientation"], strike = { textDecoration: "line-through" };
function Difference({ change }: { change: CustomChange }) {
  const word = (text: string) => (change.field === "due" ? day(text) : text);
  return SHORT.includes(change.field) ? <H gap={7} size={13.5}><T color={C.rose} style={change.before ? strike : undefined}>{change.before ? word(change.before) : "Empty"}</T><Icon name="arrow.right" size={10} color={C.quiet} /><T color={C.good}>{word(change.after)}</T></H>
    : <V gap={2} size={13.5} style={{ userSelect: "text" }}>{change.gone.map((line, at) => <T key={at} color={C.rose} style={strike}>{line}</T>)}{change.added.map((line, at) => <T key={at} color={C.good}>{line}</T>)}</V>;
}
const drafts = new Map<string, string>();
atSignOut(() => { chosen = ""; drafts.clear(); });
function Composer({ one }: { one: CustomOrder }) {
  const [text, setText] = useState(drafts.get(one.id) ?? ""), desk = mac.customDesk!, busy = !!desk.asking || mac.customs.some((next) => next.asking) || store.waitingFor("custom.ask"), ready = !!text.trim() && !busy;
  const type = (next: string) => { const kept = next.slice(0, MAX_QUESTION); drafts.set(one.id, kept); setText(kept); }, ask = () => { if (!ready) return; const question = text.trim(); type(""); void store.command({ type: "custom.ask", order: one.id, text: question }).then((answer) => { if (!answer.ok && !drafts.get(one.id)) type(question); }); };
  return <H gap={9} align="end"><div class="ask-box grow"><Area plain label="Ask about this order, or say what to change" value={text} onInput={type} min={18} max={92} style={{ fontSize: 14 }} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); ask(); } }} /></div>
    {one.canFill && <PillButton name="Fill in what’s missing" icon="sparkles" disabled={busy} help="GPT reads the records and suggests the rest. You approve it first." onClick={() => void store.command({ type: "custom.ask", order: one.id, text: desk.fill })} />}
    <Press label="Ask GPT" disabled={!ready} style={{ color: ready ? C.accent : C.quiet, paddingBottom: 3 }} onClick={ask}><Icon name="arrow.up.circle.fill" size={30} /></Press></H>;
}
/** The order's linked pictures, one at a time, with ← and → between them. */
function WebViewer({ pictures, at: first, onClose }: { pictures: string[]; at: number; onClose: () => void }) {
  const [at, setAt] = useState(first), [failed, setFailed] = useState(false), url = pictures[at], step = (by: number) => { setFailed(false); setAt((at + by + pictures.length) % pictures.length); };
  return <Sheet label="Linked picture" onClose={onClose} bg={C.page}><Arrows step={step} /><V style={{ width: "min(980px, 94vw)", height: "min(700px, 92vh)" }}><H gap={10} pad={[0, 16]} h={54}><V gap={2}><T size={14.5} weight={600}>Linked picture</T><T size={12} color={C.muted}>{at + 1} of {pictures.length} · ← → to switch</T></V><Spacer /><MiniButton icon="chevron.left" label="Previous picture" onClick={() => step(-1)} /><MiniButton icon="chevron.right" label="Next picture" onClick={() => step(1)} /><Button onClick={() => openLink(url)}>Open in browser</Button><Button onClick={onClose}>Done</Button></H><HRule />
    <V grow align="center" justify="center" pad={10}>{failed ? <T color={C.muted}>This picture couldn’t be opened.</T> : <img key={url} src={url} alt="" draggable={false} referrerpolicy="no-referrer" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", minHeight: 0 }} onError={() => setFailed(true)} />}</V></V></Sheet>;
}
function Arrows({ step }: { step: (by: number) => void }) { useKey("ArrowLeft", () => step(-1)); useKey("ArrowRight", () => step(1)); return null; }
