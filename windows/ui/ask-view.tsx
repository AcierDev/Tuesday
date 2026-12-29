// Ask Dashboard: the button in the corner with its panel, and the small marks on orders.
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { activeResults, addressOf, askDesk, badgeOf, chatLink, chatsFor, dayOf, ETSY_INBOX, etsyLink, issuesFor, linksOf, observedOf, ruleName, totalOf, warningOf, type AskResult } from "./ask.ts";
import { board } from "./board.ts";
import { Button, C, GhostLines, H, hex, HRule, PillButton, PillSwitch, placeOf, Popover, Press, Spacer, Symbol, T, Tiny, useKey, V, white } from "./kit.tsx";
import { useModel, usePageShown } from "./model.ts";
import { openLink } from "./native.ts";
import { nav, ordersScreen } from "./nav.ts";
import { customer, type Order } from "./orders.ts";

const ROOM = 76, SIZE = { width: 430, height: 560, popover: 380, popoverHeight: 480 };
const IDEAS: [string, string][] = [["Needs attention", "What needs attention?"], ["Recent activity", "Show unusual or recent activity"], ["This page", "What matters on this page?"]];
const DARK = hex(0x050b1a), WARN = hex(0xfde68a);
/** Space a page leaves at the bottom, so nothing hides behind the button. */
export const askSpace = () => (askDesk.allowed ? ROOM : 0);
const Note = ({ children }: { children: string }) => <T size={12.5} color={WARN}>{children}</T>;
const Showing = ({ open, total }: { open: number; total: number }) => (total > open ? <T size={12} color={C.quiet}>Showing {open} of {total} items.</T> : null);
const counted = (count: number) => `${count} ${count === 1 ? "item" : "items"} to review`;

export function AskCorner() {
  const { allowed, open, scan, stale, checking } = useModel(askDesk, board), shown = usePageShown();
  useKey(open ? "Escape" : "", () => askDesk.toggle(false));
  if (!allowed || !shown) return null;
  const finished = new Set((board.done ?? []).map((one) => one.id)), unsure = stale || scan?.status !== "checked" || scan.monitor?.stale === true;
  return <div class="ask-corner">{open && <Panel finished={finished} />}
    <Press class="ask-button" label={open ? "Hide Ask Dashboard" : "Open Ask Dashboard"} onClick={() => askDesk.toggle(!open)}><T size={13.5} weight={500} color={hex(0xe0f2fe)}>Ask Dashboard</T>
      <b style={{ color: unsure ? hex(0xfef3c7) : hex(0xe0f2fe), background: unsure ? hex(0xfcd34d, 0.15) : hex(0x7dd3fc, 0.15) }}>{scan ? badgeOf(scan, finished) : checking ? "…" : "?"}</b></Press></div>;
}
function Panel({ finished }: { finished: Set<string> }) {
  const { turns, searching } = useModel(askDesk), [finding, setFinding] = useState(false), [typed, setTyped] = useState(""), list = useRef<HTMLDivElement>(null), count = useRef(turns.length);
  const send = () => { if (searching) return; void askDesk.ask(typed); setTyped(""); };
  // A new question goes to the top of the panel.
  useLayoutEffect(() => { if (turns.length !== count.current) list.current?.querySelector(`[data-turn="${turns.at(-1)?.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }); count.current = turns.length; }, [turns.length]);
  return <V w={SIZE.width} h={SIZE.height} class="ask-panel" bg={DARK} role="dialog" aria-label="Ask Dashboard">
    <H pad={[11, 16]}><V gap={2}><T size={16} weight={600}>Ask Dashboard</T><T size={12} color={C.quiet}>Orders and saved Etsy reviews</T></V><Spacer />
      <Press label="Close Ask Dashboard" onClick={() => askDesk.toggle(false)} style={{ width: 28, height: 28, justifyContent: "center", color: C.muted }}><Symbol name="xmark" size={12} weight={2.4} /></Press></H>
    <H pad={[0, 14, 11, 14]}><PillSwitch options={[{ value: 0, name: "Issues" }, { value: 1, name: "Find an order" }]} selected={finding ? 1 : 0} pick={(one) => setFinding(one === 1)} /></H>
    <HRule />
    <V gap={11} pad={16} grow scroll box={list}>{finding ? <Answers finished={finished} /> : <Issues finished={finished} />}</V>
    {finding && <><HRule /><H gap={8} pad={12}><input class="ask-field" placeholder="Customer name or order number…" aria-label="Customer name or order number" value={typed} onInput={(event) => setTyped(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); send(); } }} />
      <PillButton name="Search" icon="magnifyingglass" primary disabled={searching} onClick={send} /></H></>}</V>;
}
function Issues({ finished }: { finished: Set<string> }) {
  const { scan, stale } = askDesk, open = scan ? activeResults(scan.issues, finished) : [], total = scan ? totalOf(scan, finished) : 0;
  return <>{stale && <H gap={8}><T size={13} color={WARN}>Couldn’t check just now.{scan ? " These are the last findings." : ""}</T><Spacer /><Button onClick={() => void askDesk.check()}>Try again</Button></H>}
    {scan ? <><T size={14} weight={500}>{scan.status === "unavailable" ? "Orders could not be checked." : total === 0 ? "No issues found in the available information." : counted(total)}</T>
      {scan.status === "partial" && <Note>Some orders or messages could not be checked.</Note>}{scan.monitor?.stale && <Note>Background checks haven’t finished recently, so message summaries may be out of date.</Note>}
      <Showing open={open.length} total={total} />{open.map((one) => <Card key={one.key} result={one} />)}</> : !stale && <GhostLines rows={4} />}</>;
}
function Answers({ finished }: { finished: Set<string> }) {
  const { turns, searching } = askDesk;
  return <>{!turns.length && <><T size={13.5} color={C.muted}>Search by customer name or order number.</T><H gap={7}>{IDEAS.map(([name, question]) => <Press key={name} class="ask-idea" onClick={() => void askDesk.ask(question)}>{name}</Press>)}</H></>}
    {turns.map(({ id, question, answer, problem }) => {
      const open = answer ? activeResults(answer.results, finished) : [], total = answer ? Math.max(open.length, answer.totalMatches - (answer.results.length - open.length)) : 0, warning = answer ? warningOf(answer) : "";
      return <V key={id} gap={10} data-turn={id}><Tiny>You searched</Tiny><T size={14} weight={500} select>{question}</T>
        {answer ? <><T size={13} color={C.muted}>{!open.length && answer.results.length ? "No active matches in these saved results." : answer.summary}</T>{warning && <Note>{warning}</Note>}<Showing open={open.length} total={total} />{open.map((one) => <Card key={one.key} result={one} />)}</>
          : problem ? <><Note>{problem}</Note><H><Button disabled={searching} onClick={() => void askDesk.ask(question)}>Try again</Button></H></> : <GhostLines rows={2} />}<HRule /></V>;
    })}</>;
}

/** One finding. A click opens its details. */
function Card({ result, inOrder }: { result: AskResult; inOrder?: boolean }) {
  const [open, setOpen] = useState(false), rule = ruleName(result), attention = result.severity === "attention", link = etsyLink(result);
  const show = (id: string) => { ordersScreen.set({ type: "All", search: id }); nav.open("Orders"); askDesk.toggle(false); };
  return <V r={12} bg={hex(0x0f172a, 0.7)} border={open ? hex(0x7dd3fc, 0.25) : white(0.1)}>
    <button type="button" class="ask-card" aria-expanded={open} onClick={() => setOpen(!open)}><V gap={4} grow><H gap={7}><T size={13.5} weight={600}>{result.title}</T>
      {rule && <span class="ask-rule" style={{ color: attention ? WARN : hex(0xcbd5e1), background: attention ? hex(0xfcd34d, 0.12) : hex(0x334155, 0.6) }}>{rule}</span>}</H>
      <T size={12.5} color={C.quiet} lines={open || inOrder ? undefined : 2}>{result.detail}</T></V><Symbol name="chevron.down" size={11} weight={2.4} color={C.quiet} style={{ marginTop: 3, transform: open ? "rotate(180deg)" : "" }} /></button>
    {(open || inOrder) && <V gap={10} pad={[0, 12, 12, 12]}><H gap={8}>{!inOrder && result.orderId && <Button onClick={() => show(result.orderId!)}>Open order</Button>}{link && <Button onClick={() => openLink(link)}>View messages</Button>}</H>{open && <Details result={result} />}</V>}</V>;
}
function Details({ result }: { result: AskResult }) {
  const observed = observedOf(result);
  return <>{result.facts.map((one, at) => <T key={at} size={12.5} select>{one}</T>)}
    {(result.agreements ?? []).map((one, at) => <V key={at} gap={2}><T size={12} weight={600} color={one.status === "final" ? C.good : C.quiet}>{one.status === "final" ? "Final agreement" : one.status === "proposal" ? "Proposal" : "Superseded agreement"}</T><T size={12.5} select>{one.text}</T></V>)}
    {observed && <T size={11.5} color={C.quiet}>{observed}</T>}
    {(result.messages ?? []).map((one) => <Quote key={one.id} buyer={one.sender === "buyer"} text={one.text} sent={dayOf(one.sentAt)} />)}
    {!!result.uncertainty.length && <><Tiny>Things to confirm</Tiny>{result.uncertainty.map((one, at) => <T key={at} size={12.5} color={C.quiet}>• {one}</T>)}</>}
    {linksOf(result).map((one, at) => <Press key={at} style={{ color: C.accent, fontSize: 12.5 }} onClick={() => openLink(addressOf(one.href))}>{one.label}</Press>)}</>;
}
const Quote = ({ buyer, text, sent }: { buyer: boolean; text: string; sent?: string }) =>
  <V gap={3} pad={9} r={8} bg="rgb(0 0 0 / 20%)"><T size={11} color={C.quiet}>{buyer ? "Buyer" : "Seller"}{sent ? ` · Sent ${sent}` : ""}</T><T size={12.5} select>{text}</T></V>;

const ICONS = { width: 26, one: 22, both: 18 };
/** The small orange alert and blue message buttons on an order. */
export function AskIcons({ order, issue, chat }: { order: Order; issue: boolean; chat: boolean }) {
  const [shown, setShown] = useState<{ chat: boolean; at: DOMRect } | null>(null), size = issue && chat ? ICONS.both : ICONS.one;
  const icon = (about: boolean, name: string, tint: number, fill: number, help: string) => <Press help={help} onClick={(event) => { event.stopPropagation(); setShown({ chat: about, at: placeOf(event) }); }}
    style={{ width: size, height: size, flex: "none", justifyContent: "center", borderRadius: "50%", color: hex(tint), background: hex(fill), boxShadow: `inset 0 0 0 1px ${hex(tint, 0.25)}`, marginLeft: about && issue ? -6 : 0 }}><Symbol name={name} size={11.5} /></Press>;
  return <H w={ICONS.width} justify="center" style={{ flex: "none" }}>{issue && icon(false, "exclamationmark.circle", 0xfcd34d, 0x451a03, `Show issues for ${customer(order)}`)}{chat && icon(true, "bubble.left", 0x7dd3fc, 0x082f49, `Show customer chat for ${customer(order)}`)}
    {shown && <Popover at={shown.at} edge="trailing" w={SIZE.popover} bg={DARK} onClose={() => setShown(null)}><About order={order} chat={shown.chat} /></Popover>}</H>;
}
function About({ order, chat }: { order: Order; chat: boolean }) {
  const { scan, stale } = useModel(askDesk), chats = chatsFor(scan, order.id);
  return <V gap={11} pad={16} maxH={SIZE.popoverHeight} scroll><T size={15} weight={600}>{chat ? "Customer chat" : "To review"}</T>{stale && <Note>Couldn’t check just now. These are the last findings.</Note>}
    {!chat ? issuesFor(scan, order.id).map((one) => <Card key={one.key} result={one} inOrder />) : !chats.length ? <><T size={13} color={C.muted}>This customer has sent a message. There’s no saved summary yet.</T><H><Button onClick={() => openLink(ETSY_INBOX)}>Open Etsy inbox</Button></H></>
      : chats.map((one) => <V key={one.threadId} gap={11}>{one.summary ? <><T size={13.5} select>{one.summary.text}</T>{one.summary.highlights.map((line, at) => <T key={at} size={13}>• {line}</T>)}
        {one.summary.nextAction && <><Tiny>Next step</Tiny><T size={13.5} weight={500}>{one.summary.nextAction}</T></>}{one.summary.evidence.map((line, at) => <Quote key={at} buyer={line.sender === "buyer"} text={line.text} />)}</> : <T size={13} color={C.muted}>No saved summary yet.</T>}
        {!one.historyComplete && <Note>Only part of this conversation was checked.</Note>}
        <H><Button onClick={() => openLink(chatLink(one))}>View messages</Button><Spacer /><T size={11.5} color={C.quiet}>Saved {dayOf(one.checkedAt)}</T></H></V>)}</V>;
}
