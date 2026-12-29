// Conversations an admin shared with the team. Kept in memory only.
import { useEffect, useState } from "preact/hooks";
import { board } from "./board.ts";
import { instant } from "./calendar.ts";
import { Button, C, Confirm, fade, GhostPage, H, hex, PageTitle, Press, Spacer, Symbol, T, V } from "./kit.tsx";
import { Model, useModel } from "./model.ts";
import { send } from "./native.ts";
import { atSignOut } from "./nav.ts";
import { store } from "./store.ts";

type Talk = { id: string; title: string; customer: string; source: string; order: string; note: string; sharedBy: string; sharedAt: string; messages: { from: string; at: string; text: string }[] };
const originOf = (talk: Talk) => (talk.source === "etsy" ? "Etsy" : talk.source === "email" ? "Email" : "Message");
const PATH = "/api/shared-conversations", IDLE_MS = 120_000;
class SharedDesk extends Model {
  talks: Talk[] | null = null;
  failed = false;
  problem = "";
  private checked = 0;
  private visit = 0;
  follow() { if (Date.now() - this.checked >= IDLE_MS) void this.load(); }
  async load() {
    if (!store.viewer || !store.can("shared")) return;
    this.checked = Date.now();
    const visit = this.visit, { status, data } = await send<{ conversations: Talk[] }>(PATH);
    if (visit !== this.visit) return;
    this.failed = status !== 200 || !Array.isArray(data?.conversations);
    if (!this.failed) this.talks = data!.conversations;
    this.changed();
  }
  async stop(talk: Talk) {
    const { status } = await send(`${PATH}/${talk.id}`, { method: "DELETE" });
    this.problem = status === 200 ? "" : "Couldn’t stop sharing. Try again.";
    this.changed();
    await this.load();
  }
  clear() { this.visit++; Object.assign(this, { talks: null, failed: false, problem: "", checked: 0 }); this.changed(); }
}
const desk = new SharedDesk();
board.follow(() => desk.follow());
atSignOut(() => desk.clear());

const SIDE = 270, BUBBLE = 560, HEADER = 58, LINE = hex(0x1f2937), WARN = hex(0xffbf70);
export function SharedView() {
  const { talks, failed, problem } = useModel(desk), [picked, setPicked] = useState(""), [stopping, setStopping] = useState<Talk | null>(null), open = talks?.find((one) => one.id === picked) ?? talks?.[0], again = () => void desk.load();
  useEffect(() => void desk.load(), []);
  return <V grow bg={C.page}><H gap={8} h={HEADER} pad={[0, 20]} bg={C.header} style={{ flex: "none", borderBottom: `1px solid ${LINE}` }}><PageTitle>Shared Conversations</PageTitle><Spacer />
    {problem ? <T size={13} color={WARN}>{problem}</T> : failed && talks && <H gap={8} size={13} color={WARN}><T>This list may be out of date.</T><Press style={{ textDecoration: "underline" }} onClick={again}>Try again</Press></H>}</H>
    {open ? <H grow align="stretch" style={{ minHeight: 0 }}><V w={SIDE} pad={9} gap={3} scroll bg={hex(0x111827, 0.5)} style={{ flex: "none" }}>{talks!.map((talk) => <Press key={talk.id} on={talk === open} class="shared-row" onClick={() => setPicked(talk.id)}><T size={14} weight={600} lines={1}>{talk.customer}</T><T size={12} color={C.quiet} lines={1}>{originOf(talk)} · {talk.title}</T></Press>)}</V>
      <div style={{ width: 1, flex: "none", background: LINE }} /><Conversation key={open.id} talk={open} stop={() => setStopping(open)} /></H>
      : talks ? <V grow align="center" justify="center" gap={7}><div class="shared-none"><Symbol name="square.and.arrow.up" size={24} /></div><T size={17} weight={600}>Nothing has been shared yet</T><T size={13.5} color={C.quiet}>{store.isAdmin ? "Open a conversation and choose Share with team in its ⋯ menu." : "Conversations an admin shares will show here."}</T></V>
        : failed ? <V grow align="center" justify="center" gap={11}><T size={17} weight={600}>Conversations couldn’t load</T><Button onClick={again}>Try again</Button></V> : <GhostPage />}
    {stopping && <Confirm title="Stop sharing this conversation?" text={`The team won’t see “${stopping.title}” anymore. Your own copy stays.`} action="Stop sharing" danger onYes={() => void desk.stop(stopping)} onClose={() => setStopping(null)} />}</V>;
}
const timeOf = (at: string) => (!at ? "" : ` · ${Number.isNaN(Date.parse(at)) ? at : instant(at)}`);
function Conversation({ talk, stop }: { talk: Talk; stop: () => void }) {
  return <V grow scroll pad={20} gap={14}><H align="start" style={{ flex: "none" }}><V gap={3}><T size={18} weight={600}>{talk.title}</T><T size={12.5} color={C.quiet}>{[talk.customer, talk.order && `Order ${talk.order}`, talk.sharedBy && `Shared by ${talk.sharedBy}`].filter(Boolean).join(" · ")}</T></V><Spacer min={8} />{store.isAdmin && <Button onClick={stop}>Stop sharing</Button>}</H>
    {talk.note && <T size={13.5} color={hex(0xfde68a)} style={{ flex: "none", padding: 12, borderRadius: 11, background: hex(0xfbbf24, 0.1), whiteSpace: "pre-wrap" }}>{talk.note}</T>}
    {talk.messages.map((message, at) => { const ours = message.from === "us"; return <V key={at} gap={4} align={ours ? "end" : "start"} style={{ flex: "none" }}><T size={14} select style={{ maxWidth: BUBBLE, padding: "9px 14px", borderRadius: 15, background: ours ? fade(hex(0x0284c7), 0.3) : LINE, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{message.text}</T><T size={11.5} color={C.quiet}>{ours ? "Everwood" : talk.customer}{timeOf(message.at)}</T></V>; })}</V>;
}
