// Mail setup and Activity. Gmail and the checks run on the Mac, so their switches here ask the Mac.
import { useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import type { DeskCommand, Event, Setup } from "./desk-types.ts";
import { Identity, shortDate, SourceMark, StateChip } from "./inbox-parts.tsx";
import { ActionButton, Button, C, Confirm, H, HRule, hex, MiniButton, Press, Sheet, Spacer, Spinner, Symbol as Icon, T, Tiny, Toggle, V } from "./kit.tsx";
import { mac } from "./mac-data.ts";
import { useModel } from "./model.ts";
import { copy, openLink } from "./native.ts";
import { nav } from "./nav.ts";
import { inbox, stateOf } from "./shelves.ts";
import { store, type Thread } from "./store.ts";

const TINT = hex(0x60a5fa), ORANGE = hex(0xff9f0a), RECENT = 4;
const Card = ({ children, gap = 10 }: { children: ComponentChildren; gap?: number }) => <V gap={gap} pad={15} r={14} bg={hex(0xffffff, 0.045)} border={hex(0xffffff, 0.075)} size={14} style={{ flex: "none" }}>{children}</V>;
const Heading = ({ icon, children }: { icon: string; children: string }) => <H gap={8}><Icon name={icon} size={15} color={TINT} /><T size={15} weight={600}>{children}</T></H>;
const Quiet = ({ children }: { children: ComponentChildren }) => <T size={13} color={C.muted} style={{ lineHeight: 1.45 }}>{children}</T>;
const Web = ({ name, url }: { name: string; url: string }) => <Press style={{ gap: 5, color: TINT, fontWeight: 500 }} onClick={() => openLink(url)}>{name}<Icon name="arrow.up.right" size={11} /></Press>;

/** Where the code from the Mac goes. */
function ConnectCard() {
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [asking, setAsking] = useState(false), on = store.paired && !store.unpaired, away = on && store.loaded && !store.macAwake;
  const go = async () => { if (busy || !code.trim()) return; setBusy(true); setProblem(""); const wrong = await store.pair(code.trim()); setBusy(false); if (wrong) setProblem(wrong); else setCode(""); };
  return <Card gap={9}><H gap={8}><Heading icon="desktopcomputer">Your Mac</Heading><Spacer />{on ? <Button onClick={() => setAsking(true)}>Disconnect…</Button> : busy && <Spinner />}</H>
    <Quiet>{on ? (away ? "Connected. Your Mac is asleep or the app is closed there, so replies and checks wait until it wakes." : mac.older ? "Connected. Update Everwood Inbox on your Mac to see Tasks, Custom orders and Today here." : "Connected. Your messages, tasks and custom orders come from Everwood Inbox on your Mac, scrambled so only your devices can read them.")
      : store.unpaired ? "Your Mac disconnected this computer. Paste a new code to connect again." : "Your messages, tasks and custom orders live on your Mac. To see them here, open Mail setup on your Mac, press Show code or Connect a phone, then Copy code."}</Quiet>
    {!on && <form onSubmit={(event) => { event.preventDefault(); void go(); }}><H gap={10}><input class="field grow" type="password" autocomplete="off" aria-label="Code from your Mac" placeholder="Paste the code from your Mac" value={code} onInput={(event) => setCode(event.currentTarget.value)} /><ActionButton name="Connect" icon="link" primary disabled={busy || !code.trim()} onClick={() => void go()} /></H></form>}
    {problem && <T color={ORANGE}>{problem}</T>}
    {asking && <Confirm title="Disconnect from your Mac?" text="Your messages, tasks and custom orders are removed from this computer. Everything on your Mac stays." action="Disconnect" danger onYes={() => void store.dropInbox()} onClose={() => setAsking(false)} />}</Card>;
}
/** Who is signed in, and where an employee's code goes. */
function StaffSetup({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), on = store.paired && !store.unpaired;
  const go = async () => { if (busy || !code.trim()) return; setBusy(true); setProblem(""); const wrong = await store.pair(code.trim()); setBusy(false); if (wrong) setProblem(wrong); else setCode(""); };
  return <Sheet label="This computer" w={560} h={430} onClose={onClose}><H gap={11} pad={[18, 24]}><Icon name="desktopcomputer" size={20} color={TINT} /><T size={22} weight={600}>This computer</T><Spacer /><Button onClick={onClose}>Done</Button></H><HRule />
    <V scroll grow gap={14} pad={[16, 23]}><Card gap={9}><H gap={8}><Heading icon="person">{`Signed in as ${store.viewer?.name ?? ""}`}</Heading><Spacer /><Button onClick={() => void store.signOut()}>Switch login</Button></H><Quiet>An admin chooses what this login shows, in People and access.</Quiet></Card>
      <Card gap={9}><H gap={8}><Heading icon="link">{on ? "Connected to the shop’s Mac" : "Connect to the shop’s Mac"}</Heading><Spacer />{busy && <Spinner />}</H>
        <Quiet>{on ? (store.loaded && !store.macAwake ? "The Mac is asleep or the app is closed there, so changes wait until it wakes." : "This login’s sections come from Everwood Inbox there.") : `${store.unpaired ? "This computer was disconnected. " : ""}On the Mac, an admin opens People and access, presses Connect their computer beside ${store.viewer?.name ?? "this login"}, and copies the code. Paste it here once.`}</Quiet>
        {!on && <form onSubmit={(event) => { event.preventDefault(); void go(); }}><H gap={10}><input class="field grow" type="password" autocomplete="off" aria-label="Code from the Mac" placeholder="Paste the code" value={code} onInput={(event) => setCode(event.currentTarget.value)} /><ActionButton name="Connect" icon="link" primary disabled={busy || !code.trim()} onClick={() => void go()} /></H></form>}
        {problem && <T color={ORANGE}>{problem}</T>}</Card>
      {store.sees("inbox") && <Card gap={9}><Toggle on={store.news.state === "on"} disabled={!store.paired} onChange={(yes: boolean) => void (yes ? store.allowNews() : store.refuseNews())}>Alert me about new messages</Toggle><Quiet>Alerts show while Everwood is open here.</Quiet></Card>}</V></Sheet>;
}
export function SetupPanel({ onClose }: { onClose: () => void }) {
  useModel(store);
  return store.isAdmin ? <MailSetup onClose={onClose} /> : <StaffSetup onClose={onClose} />;
}
/** When each place was last read, and what needs the owner. */
function MailSources({ setup, onReconnect }: { setup: Setup; onReconnect: () => void }) {
  const { gmail, missed } = setup, signIn = !!missed.reconnect;
  const row = (name: string, last: string, note: string, stale: boolean) => { const bad = stale || !last || !!note; return <H key={name} gap={8} size={13}><i class="source-dot" style={{ background: bad ? C.amber : C.good }} /><T>{name}</T><Spacer /><T color={bad ? C.amber : C.muted}>{[note, stale ? "Out of date" : "", last ? `Last checked ${shortDate(last, true)}` : "No successful check yet"].filter(Boolean).join(" · ")}</T></H>; };
  return <V gap={7} pad={11} r={10} bg="rgb(255 255 255 / 3%)">{row("New mail, every minute", gmail.lastCheck, gmail.failed ? "Last try failed" : "", !!gmail.stale)}{missed.sources!.map((one) => row(one.name, one.last, one.note, one.stale))}
    {missed.last && missed.result && <H gap={8}><T size={13} color={signIn || missed.sources!.some((one) => one.note) ? C.amber : C.muted}>{shortDate(missed.last, true)}: {missed.result}</T><Spacer />{signIn && <Button disabled={missed.asking} help="Opens the sign-in page in ChatGPT on your Mac. Only you sign in." onClick={onReconnect}>Reconnect</Button>}</H>}</V>;
}
function MailSetup({ onClose }: { onClose: () => void }) {
  useModel(store, mac);
  const { setup } = mac, gmail = setup?.gmail, [copied, setCopied] = useState(false), tell = (command: DeskCommand) => void store.command(command);
  const shop = (name: string, url: string, out?: boolean) => <button type="button" class="sys grow" style={{ height: 30, color: TINT, fontWeight: 500 }} onClick={() => { onClose(); openLink(url); }}>{name}{out && <> <Icon name="arrow.up.right" size={11} /></>}</button>;
  return <Sheet label="Mail setup" w={625} h={655} onClose={onClose}><H gap={11} pad={[18, 24]}><Icon name="tray.and.arrow.down" size={20} color={TINT} /><T size={22} weight={600}>Mail setup</T><Spacer /><Button onClick={onClose}>Done</Button></H><HRule />
    <V scroll grow gap={14} pad={[16, 23]}><ConnectCard />
      {setup && gmail && <><Card><H gap={8}><Heading icon="envelope">Gmail · Optional</Heading><Spacer />{gmail.connected && <T size={12.5} weight={500} color={C.muted}>Saved on your Mac</T>}</H><T color={C.muted}>Gmail adds shop alerts, saves routed mail and lets you review and send email replies.</T>
        {gmail.connected ? <><H gap={8}><T select>{gmail.account}</T><Spacer /><Button disabled={gmail.busy} onClick={() => tell({ type: "mail.check" })}>Check now</Button></H>
          <Toggle on={gmail.automatic} onChange={(on: boolean) => tell({ type: "mail.automatic", on })}>Check every minute while the app is running on your Mac</Toggle><Toggle on={setup.chat.on} onChange={(on: boolean) => tell({ type: "chat.on", on })}>Send new customer messages to the Messages chat in ChatGPT</Toggle>
          <H gap={8}><div class="grow"><Toggle on={setup.missed.on} onChange={(on: boolean) => tell({ type: "missed.on", on })}>{`Have it look for missed messages at ${setup.missed.times}`}</Toggle></div><Button disabled={setup.missed.asking} onClick={() => tell({ type: "missed.check" })}>Check now</Button></H>
          {setup.missed.sources ? <MailSources setup={setup} onReconnect={() => tell({ type: "missed.reconnect" })} /> : setup.missed.last && <Quiet>Last finished {shortDate(setup.missed.last, true)} · {setup.missed.added === 0 ? "Nothing missed" : setup.missed.added === 1 ? "1 message added" : `${setup.missed.added} messages added`}</Quiet>}{[setup.missed.problem, setup.chat.problem].filter(Boolean).map((line) => <T key={line} size={13} color={C.amber}>{line}</T>)}
          {setup.missed.sources && <Quiet>Closing the window on your Mac keeps checks running. If the app quits or the Mac restarts, it reopens within a minute. To keep it closed, turn off the minute checks first.</Quiet>}</>
          : <T>Connect Gmail in Mail setup on your Mac. Its app password is kept there and never leaves it.</T>}
        {gmail.status && <H gap={7}>{gmail.busy && <Spinner />}<T size={13} color={gmail.failed ? ORANGE : C.muted}>{gmail.status}</T></H>}</Card>
        <Card gap={9}><Heading icon="desktopcomputer">On your Mac</Heading>{([["messages", "Alert me about new messages"], ["urgent", "Alert me about urgent ones: refunds, problems and deadlines"], ["summary", "Alert me each morning with the daily summary"]] as const).map(([how, label]) => <Toggle key={how} on={setup.alerts[how]} onChange={(on: boolean) => tell({ type: "alerts", how, on })}>{label}</Toggle>)}
          <Quiet>These are the alerts your Mac shows. Alerts name the shop only, never the customer or message.</Quiet>{setup.alerts.problem && <T size={13} color={ORANGE}>{setup.alerts.problem}</T>}</Card></>}
      <Card gap={9}><Heading icon="bell">On this computer</Heading><Toggle on={store.news.state === "on"} disabled={!store.paired} onChange={(on: boolean) => void (on ? store.allowNews() : store.refuseNews())}>Alert me about new messages</Toggle><Quiet>Alerts show while Everwood is open here.</Quiet></Card>
      <Card gap={11}><Heading icon="storefront">Open a shop inbox</Heading><T>Each shop opens in your browser.</T><H gap={9}>{shop("Etsy · EverwoodUS", "https://www.etsy.com/messages", true)}{shop("Etsy · WoodForm", "https://www.etsy.com/messages", true)}{shop("Shopify", "https://inbox.shopify.com", true)}</H><Quiet>You’ll see messages directly on Etsy or Shopify. Signing in won’t copy them to your archive.</Quiet></Card>
      {gmail?.alias && <Card gap={9}><Heading icon="tray.and.arrow.down">Email routing</Heading><T color={C.muted}>Shopify contact forms and order alerts go directly to {gmail.account}. No forwarding needed. Etsy emails appear as alerts only.</T><T color={C.muted}>Use this address for other customer emails you want to save.</T>
        <H gap={8}><T size={15} weight={500} color={TINT} select mono>{gmail.alias}</T><Spacer /><Button onClick={() => { copy(gmail.alias); setCopied(true); }}>{copied ? "Copied" : "Copy"}</Button></H><Quiet>Look under Everwood in Gmail for messages that skip the inbox.</Quiet><H gap={18}><Web name="Everwood label" url="https://mail.google.com/mail/u/0/#label/Everwood" /><Web name="Gmail filters" url="https://mail.google.com/mail/u/0/#settings/filters" /></H></Card>}
      <Delivery /></V></Sheet>;
}
const Delivery = () => <Card gap={6}><Heading icon="paperplane">Sending</Heading><Quiet>Etsy replies go out through ChatGPT on your Mac and email through Gmail there. Your Mac must be awake with Everwood Inbox open.{mac.setup && !mac.setup.etsyReady ? " ChatGPT isn’t open there right now." : ""}</Quiet></Card>;

const SENT = hex(0x84c8ff), BAD = hex(0xff9a90), LOOK: Record<string, [string, string]> = { sent: ["paperplane.fill", SENT], send: ["paperplane.fill", SENT], success: ["checkmark.circle.fill", C.good], ok: ["checkmark.circle.fill", C.good], error: ["exclamationmark.circle.fill", BAD], failed: ["exclamationmark.circle.fill", BAD], warning: ["exclamationmark.triangle.fill", C.amber], alert: ["exclamationmark.triangle.fill", C.amber],
  pending: ["clock", C.amber], waiting: ["clock", C.amber], draft: ["square.and.pencil", C.good], ready: ["square.and.pencil", C.good], archive: ["archivebox", C.muted], mail: ["envelope.fill", SENT], new: ["envelope.fill", SENT] };
export const eventLook = (kind: string): [string, string] => LOOK[kind] ?? ["info.circle", C.muted];
function Row({ children, onClick }: { children: ComponentChildren; onClick?: () => void }) {
  const inside = <>{children}{onClick && <Icon name="chevron.right" size={11} weight={2.4} color={C.quiet} />}</>;
  return onClick ? <button type="button" class="hs activity-row" title="Open this conversation" onClick={onClick}>{inside}</button> : <div class="hs activity-row still">{inside}</div>;
}
export function ActivityPanel({ onClose }: { onClose: () => void }) {
  useModel(store, mac);
  const [all, setAll] = useState(false), events: Event[] = mac.today?.events ?? [], list = [...store.threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), named = (id: string) => store.threads.find((one) => one.id === id);
  const go = (thread: Thread) => { inbox.jump(thread.id); nav.go("inbox"); onClose(); };
  return <Sheet label="Activity" w={590} h={555} onClose={onClose}><H gap={10} pad={[15, 22]}><T size={21} weight={600}>Activity</T><Spacer /><H gap={5} color={C.muted}><Icon name="lock" size={12} /><T size={12.5}>{store.words("On your Mac")}</T></H><MiniButton icon="xmark" label="Close activity" onClick={onClose} /></H><HRule />
    <V scroll grow gap={2} pad={[18, 12]}>{mac.today?.eventsProblem && <H gap={6} pad={12} color={C.amber}><Icon name="exclamationmark.triangle" size={13} /><T>{mac.today.eventsProblem}</T></H>}
      <H pad={[0, 12, 6, 12]}><Tiny>Recent activity</Tiny><Spacer />{events.length > RECENT && <Press style={{ color: C.accent, fontWeight: 500 }} onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${events.length}`}</Press>}</H>
      {!events.length && <T size={14} color={C.muted} style={{ padding: 12 }}>{mac.older ? "Update Everwood Inbox on your Mac to see its activity here." : "Mail checks and reply updates will appear here."}</T>}
      {events.slice(0, all ? undefined : RECENT).map((event) => { const [icon, tint] = eventLook(event.kind), thread = event.thread ? named(event.thread) : undefined, extra = [thread?.name, event.detail].filter(Boolean).join("  ·  ");
        return <Row key={event.id} onClick={thread && (() => go(thread))}><span class="round" style={{ background: `color-mix(in srgb, ${tint} 10%, transparent)`, color: tint }}><Icon name={icon} size={14.5} /></span><V gap={4} grow><H gap={8}><T size={14} weight={600} lines={2}>{event.title}</T><Spacer /><T size={12.5} color={C.muted} wide>{shortDate(event.at, true)}</T></H>{extra && <T size={13} color={C.muted}>{extra}</T>}</V></Row>; })}
      <div style={{ padding: "13px 12px" }}><HRule /></div><H pad={[0, 12, 5, 12]}><Tiny>Saved conversations</Tiny><Spacer /><T size={12.5} color={C.quiet}>Last updated</T></H>{!list.length && <T size={14} color={C.muted} style={{ padding: 12 }}>No saved conversations yet.</T>}
      {list.map((thread) => <Row key={thread.id} onClick={() => go(thread)}><Identity thread={thread} size={32} /><V gap={4} grow><H gap={7}><T size={14} weight={600} lines={1}>{thread.name}</T><SourceMark source={thread.source} size={14} /><Spacer /><T size={12.5} color={C.muted} wide>{shortDate(thread.updatedAt, true)}</T></H><H gap={8}><T size={13} color={C.muted} lines={1}>{thread.subject || "New inquiry"}</T><Spacer /><StateChip state={stateOf(thread)} /></H></V></Row>)}</V></Sheet>;
}
