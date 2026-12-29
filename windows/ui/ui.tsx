import type { ComponentChildren, JSX } from "preact";
import { useEffect, useLayoutEffect, useReducer, useState } from "preact/hooks";
import { SHOP_ZONE } from "./config.ts";
import { openLink } from "./native.ts";
import { store, type FileRef, type Thread } from "./store.ts";

/** Draws again whenever anything in the store changes. */
export function useStore() {
  const [, draw] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(() => store.subscribe(() => draw(0)), []);
  return store;
}

const PATHS = {
  sun: "M12 4V2m0 20v-2m8-8h2M2 12h2m13.7-5.7 1.4-1.4M4.9 19.1l1.4-1.4m11.4 0 1.4 1.4M4.9 4.9l1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  inbox: "M3 13h5l1.5 3h5L16 13h5M5.5 5h13L21 13v6H3v-6L5.5 5Z",
  box: "M12 3 4 7v10l8 4 8-4V7l-8-4Zm0 0v0M4 7l8 4 8-4M12 11v10",
  grid: "M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h6v6h-6v-6Z",
  back: "m14 5-7 7 7 7", next: "m9 5 7 7-7 7", close: "M6 6l12 12M18 6 6 18", more: "M5 12h.01M12 12h.01M19 12h.01", plus: "M12 5v14M5 12h14",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4.5 4.5", pin: "M9 3h6l-1 6 3 4H7l3-4-1-6Zm3 10v8", clip: "m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7L9.500 17a1.700 1.700 0 0 1-2.400-2.400L15 6.800",
  spark: "M12 3l1.900 5.600L19.500 10.500l-5.600 1.900L12 18l-1.900-5.600L4.500 10.500l5.600-1.900L12 3Zm7 13v5m-2.500-2.500h5", chat: "M4 5h16v11H9l-5 4V5Z", send: "M4 12 20 4l-5 16-3.500-6.500L4 12Z",
  calendar: "M4 6h16v14H4V6Zm0 4h16M8 3v5m8-5v5", chart: "M5 20V11m7 9V4m7 16v-6", people: "M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm-6 14c0-3 2.500-5 6-5s6 2 6 5M16 5.500a3 3 0 0 1 0 5.500m2 3c2 .600 3 2.400 3 5",
  print: "M7 9V4h10v5M7 16H4V9h16v7h-3M7 13h10v7H7v-7Z", label: "M4 6h16v12H4V6Zm4 3v6m3-6v6m2-6v6m3-6v6", calc: "M6 3h12v18H6V3Zm3 4h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0-6v3m0 12v3M3 12h3m12 0h3M5.600 5.600l2.200 2.200m8.400 8.400 2.200 2.200m0-12.800-2.200 2.200m-8.400 8.400-2.200 2.200", phone: "M7 2h10v20H7V2Zm4 17h2",
  plan: "M5 4h14v17H5V4Zm3 5h8M8 13h8M8 17h5", ruler: "M3 15 15 3l6 6L9 21l-6-6Zm5-1 2 2m1-5 2 2m1-5 2 2", trash: "M5 7h14M9 7V4h6v3M7 7l1 14h8l1-14", check: "m5 12 5 5L20 7", refresh: "M20 5v5h-5M19 14a7.500 7.500 0 1 1-1-7l2 3",
  file: "M6 3h8l4 4v14H6V3Zm8 0v4h4", pause: "M8 5v14m8-14v14", out: "M14 4h6v6m0-6-9 9M18 14v6H4V6h6",
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 22, fill }: { name: IconName; size?: number; fill?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" stroke-width={name === "more" ? 3 : 1.7} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
export const IconButton = ({ icon, label, onClick, on }: { icon: IconName; label: string; onClick: () => void; on?: boolean }) =>
  <button type="button" class={`icon${on ? " on" : ""}`} aria-label={label} onClick={onClick}><Icon name={icon} fill={on} /></button>;

export const STATES: Record<string, string> = { ready: "Draft ready", needs: "Needs reply", pending: "Check sent mail", sending: "Sending", alert: "Shop alert", sent: "Sent", closed: "Archived" };
export const Chip = ({ kind, children }: { kind: string; children: ComponentChildren }) => <span class={`chip ${kind}`}>{children}</span>;

export function when(at: string, long = false) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  const day = (one: Date) => one.toLocaleDateString("en-CA", { timeZone: SHOP_ZONE });
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: SHOP_ZONE });
  if (day(date) === day(new Date())) return time;
  const short = date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: SHOP_ZONE });
  return long ? `${short}, ${time}` : short;
}
const TINTS = ["#60a5fa", "#34d399", "#b6a2ff", "#ffb580", "#62e3bf", "#ff979c", "#84c8ff"];
export function Face({ thread, size = 40 }: { thread: Thread; size?: number }) {
  const letters = thread.name.split(/\s+/).map((word) => word[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
  const tint = TINTS[[...thread.name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TINTS.length];
  return <span class="face" style={{ width: size, height: size, color: tint, background: `${tint}26`, fontSize: size * 0.36 }} aria-hidden="true">{letters}</span>;
}
export const Source = ({ name }: { name: string }) => <span class={`source ${/etsy|everwoodus|woodform/i.test(name) ? "etsy" : ""}`}>{name}</span>;

/** A panel that comes up from the bottom. */
const closers: (() => void)[] = [];
/** Escape closes the top panel first. */
export function closeTop() { const close = closers[closers.length - 1]; close?.(); return !!close; }
export function useCloser(close: () => void) {
  useEffect(() => { closers.push(close); return () => { closers.splice(closers.lastIndexOf(close), 1); }; }, []);
}
export function Sheet({ title, onClose, children, action }: { title: string; onClose: () => void; children: ComponentChildren; action?: ComponentChildren }) {
  useCloser(onClose);
  return <div class="shade" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section class="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header><h2>{title}</h2>{action}<IconButton icon="close" label="Close" onClick={onClose} /></header>
      <div class="sheet-body">{children}</div>
    </section>
  </div>;
}
export const Row = ({ icon, title, detail, onClick, danger, end }: { icon?: IconName; title: string; detail?: string; onClick?: () => void; danger?: boolean; end?: ComponentChildren }) =>
  <button type="button" class={`row${danger ? " danger" : ""}`} onClick={onClick} disabled={!onClick}>
    {icon && <Icon name={icon} />}<span class="grow"><b>{title}</b>{detail && <small>{detail}</small>}</span>{end}</button>;
export const Empty = ({ title, children }: { title: string; children?: ComponentChildren }) => <div class="empty"><b>{title}</b>{children}</div>;
export const Search = ({ value, onInput, label }: { value: string; onInput: (text: string) => void; label: string }) =>
  <label class="search"><Icon name="search" size={18} /><input type="search" placeholder={label} aria-label={label} value={value} onInput={(event) => onInput(event.currentTarget.value)} autocomplete="off" autocapitalize="off" /></label>;

/** Message text with its web addresses clickable. Never drawn as HTML. */
export function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g);
  return <>{parts.map((part, at) => at % 2 ? <a key={at} href="#" onClick={(event: JSX.TargetedMouseEvent<HTMLAnchorElement>) => { event.preventDefault(); openLink(part.replace(/^http:/, "https:")); }}>{part}</a> : part)}</>;
}
export function usePicture(file: FileRef, wanted = true) {
  const [url, setUrl] = useState(""), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    setUrl(""); setFailed(false);
    store.picture(file).then((next) => { if (here) setUrl(next); }, () => { if (here) setFailed(true); });
    return () => { here = false; };
  }, [file.id, wanted]);
  return { url, failed };
}
