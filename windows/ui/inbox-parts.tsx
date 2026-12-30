// Small pieces the inbox, Today and Tasks share.
import { photos } from "./board.ts";
import { format, HERE } from "./days.ts";
import { C, fade, H, hex, Symbol as Icon, T, V } from "./kit.tsx";
import { useModel } from "./model.ts";
import { HOLD_TITLE } from "./shelves.ts";
import type { Thread } from "./store.ts";
import { BuyerPicture } from "./order-parts.tsx";

export const ink = (state: string) => ({ ready: C.good, needs: hex(0xffbf70), pending: hex(0xffbf70), sent: hex(0x84c8ff), sending: hex(0x84c8ff), alert: hex(0xff927b) } as Record<string, string>)[state] ?? C.muted;
export const stateLabel = (state: string) => ({ ready: "Draft ready", needs: "Needs reply", pending: "Check sent mail", sending: "Sending", alert: "Shop alert", sent: "Sent", closed: "Archived" } as Record<string, string>)[state] ?? state;
export const StateChip = ({ state }: { state: string }) => <H gap={5} pad={[5, 9]} r={99} color={ink(state)} bg={fade(ink(state), 0.11)}><i class="dot" style={{ background: ink(state) }} /><T size={12} weight={600} wide>{stateLabel(state)}</T></H>;
export const UrgentChip = ({ urgency }: { urgency: string }) => <H gap={4} pad={[4, 8]} r={99} color={C.rose} bg={hex(0xff979c, 0.13)} style={{ flex: "none" }} help={`The newest message mentions a ${urgency === "Refund" ? "refund or cancellation" : urgency.toLowerCase()}`}><Icon name="exclamationmark.circle.fill" size={10.5} /><T size={12} weight={600} wide>{urgency}</T></H>;

/** In this computer's own time zone, as the Mac app writes them. */
export function shortDate(at: string, time = false) {
  const date = new Date(at);
  if (!at || Number.isNaN(date.getTime())) return "";
  const part = (options: Intl.DateTimeFormatOptions) => format(options, HERE).format(date), clock = part({ hour: "numeric", minute: "2-digit" }), now = new Date(), before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return time ? `Today, ${clock}` : clock;
  if (date.toDateString() === before.toDateString()) return time ? `Yesterday, ${clock}` : "Yesterday";
  const day = part({ month: "short", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
  return time ? `${day}  ·  ${clock}` : day;
}
const HUES = [0xffb580, 0x62e3bf, 0xc2aeff, 0xff9fbf, 0x84c8ff, 0xbddb77];
export function Identity({ thread, size = 35 }: { thread: Thread; size?: number }) {
  useModel(photos);
  const hue = HUES[new TextEncoder().encode(thread.name).reduce((sum, byte) => sum + byte, 0) % HUES.length], url = photos.forTalk(thread), letters = thread.name.split(" ").filter(Boolean).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();
  return <span aria-hidden="true" style={{ position: "relative", flex: "none", width: size, height: size, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: size * 0.37, fontWeight: 600, color: hex(hue), background: `linear-gradient(135deg, ${hex(hue, 0.3)}, ${hex(hue, 0.13)})`, boxShadow: `inset 0 0 0 1px ${hex(hue, 0.28)}` }}>{letters}{url && <span style={{ position: "absolute", inset: 0 }}><BuyerPicture url={url} size={size} /></span>}</span>;
}
/** The service a conversation came from, as its icon. */
export function SourceMark({ source, size = 15 }: { source: string; size?: number }) {
  const box = { width: size, height: size, flex: "none", display: "block" } as const;
  if (source === "Gmail") return <svg style={box} viewBox="52 42 88 66" role="img" aria-label="Gmail"><title>Gmail</title><path fill="#4285f4" d="M58 108h14V74L52 59v43c0 3.32 2.69 6 6 6" /><path fill="#34a853" d="M120 108h14c3.32 0 6-2.69 6-6V59l-20 15" /><path fill="#fbbc04" d="M120 48v26l20-15v-8c0-7.42-8.47-11.65-14.4-7.2" /><path fill="#ea4335" d="M72 74V48l24 18 24-18v26L96 92" /><path fill="#c5221f" d="M52 51v8l20 15V48l-5.6-4.2c-5.94-4.45-14.4-.22-14.4 7.2" /></svg>;
  if (source === "Shopify") return <svg style={box} viewBox="0 0 64 64" role="img" aria-label="Shopify"><title>Shopify</title><path fill="none" stroke="#95bf47" stroke-width="5" d="M22 20C22 9 27 4 32 4s10 5 10 16" /><path fill="#95bf47" d="M11 17h42l5 44H6z" /><text x="32" y="53" text-anchor="middle" fill="#fff" font-size="38" font-weight="800" font-style="italic">S</text></svg>;
  if (source === "Etsy") return <span role="img" aria-label="Etsy" title="Etsy" style={{ ...box, display: "grid", placeItems: "center", borderRadius: size * 0.22, background: hex(0xf1641e), color: "#fff", font: `${size * 0.82}px/1 Georgia, serif` }}>E</span>;
  return <span role="img" aria-label={source} title={source} style={box}><Icon name="tree" size={size * 0.86} color={hex(0xe7c496)} /></span>;
}
export const HoldNotice = ({ reason, compact }: { reason: string; compact?: boolean }) => <H gap={6} align="start" color={C.amber}><Icon name="pause.circle" size={compact ? 12 : 14} /><V gap={3}><T size={compact ? 12 : 14} weight={600}>{HOLD_TITLE}</T>{reason && <T size={compact ? 12 : 13} color={C.text} lines={compact ? 2 : 3} help={reason}>{reason}</T>}</V></H>;
