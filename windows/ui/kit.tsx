// The pieces every screen is drawn with. They follow SwiftUI's stacks and the Mac app's Style.swift, so a Mac screen reads the same here.
import type { ComponentChildren, JSX, RefObject } from "preact";
import { createPortal } from "preact/compat";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { createContext } from "preact";
import { linked } from "./orders.ts";
import { Model, useModel, usePageShown } from "./model.ts";
import { openLink } from "./native.ts";
import { Symbol } from "./symbols.tsx";

/** 0x60a5fa with an opacity, as the Mac app writes its colors. */
export const hex = (color: number, opacity = 1) => `rgb(${color >> 16 & 255} ${color >> 8 & 255} ${color & 255}${opacity < 1 ? ` / ${Math.round(opacity * 1000) / 10}%` : ""})`;
/** A color made partly clear. Works on any CSS color. */
export const fade = (color: string, opacity: number) => `color-mix(in srgb, ${color} ${Math.round(opacity * 1000) / 10}%, transparent)`;
export const white = (opacity: number) => hex(0xffffff, opacity);
export const C = { page: hex(0x020617), header: hex(0x030712), navy: hex(0x0d183b), accent: hex(0x60a5fa), good: hex(0x34d399), pillFill: hex(0x1f2937, 0.6), pillOn: hex(0x374151), ring: hex(0x374151, 0.6),
  shell: hex(0x020617), rail: hex(0x0a1020), panel: hex(0x0b1120), tile: hex(0x1f2937), muted: hex(0xb3bdcb), quiet: hex(0x9aa6b8), line: white(0.1), text: hex(0xf9fafb), amber: hex(0xffbf70), peach: hex(0xffb580), rose: hex(0xff979c), sky: hex(0x84c8ff), link: hex(0x9acffd) } as const;

// MARK: Stacks and text

type Pad = number | [number, number] | [number, number, number, number];
const pads = (pad?: Pad) => (pad === undefined ? undefined : typeof pad === "number" ? `${pad}px` : pad.map((one) => `${one}px`).join(" "));
export type BoxProps = Omit<JSX.HTMLAttributes<HTMLDivElement>, "style" | "size" | "ref"> & {
  /** Space between the things inside. */ gap?: number;
  /** All sides, [top and bottom, left and right], or [top, right, bottom, left]. */ pad?: Pad;
  /** Across the stack: "start", "center", "end", "baseline" or "stretch". */ align?: string;
  /** Along the stack. */ justify?: string;
  /** Takes the room that is left. */ grow?: boolean;
  w?: number | string; h?: number | string; minW?: number; maxW?: number; minH?: number; maxH?: number;
  bg?: string; border?: string; r?: number; color?: string; size?: number; weight?: number;
  scroll?: boolean; wrap?: boolean; style?: JSX.CSSProperties; box?: RefObject<HTMLDivElement>; help?: string;
};
export const strokeOf = (color: string) => `inset 0 0 0 1px ${color}`;
function lay(direction: "row" | "column", props: BoxProps) {
  const { gap, pad, align, justify, grow, w, h, minW, maxW, minH, maxH, bg, border, r, color, size, weight, scroll, wrap, style, box, help, class: className, ...rest } = props;
  return <div {...rest} ref={box} title={help} class={`${direction === "row" ? "hs" : "vs"}${scroll ? " scroll" : ""}${className ? ` ${className}` : ""}`} style={{ gap, padding: pads(pad), alignItems: align && (align === "start" || align === "end" ? `flex-${align}` : align), justifyContent: justify,
    flex: grow ? "1 1 0" : undefined, minWidth: minW ?? (grow ? 0 : undefined), minHeight: minH ?? (grow && direction === "column" ? 0 : undefined), width: w, height: h, maxWidth: maxW, maxHeight: maxH,
    background: bg, boxShadow: border && strokeOf(border), borderRadius: r, color, fontSize: size, fontWeight: weight, flexWrap: wrap ? "wrap" : undefined, ...style }} />;
}
/** HStack: things in a row, centered on each other. */
export const H = (props: BoxProps) => lay("row", props);
/** VStack: things on top of each other, from the left. */
export const V = (props: BoxProps) => lay("column", props);
export const Spacer = ({ min = 0 }: { min?: number }) => <div class="spacer" style={{ minWidth: min, minHeight: min }} />;
/** Words. `lines` cuts them off with "…" after that many lines. */
export function T({ size, weight, color, lines, wide, mono, center, italic, select, help, style, class: className, children }: { size?: number; weight?: number; color?: string; lines?: number; /** Keeps its width instead of giving way. */ wide?: boolean; /** Numbers that line up. */ mono?: boolean; center?: boolean; italic?: boolean; select?: boolean; help?: string; style?: JSX.CSSProperties; class?: string; children?: ComponentChildren }) {
  const cut = lines ? (lines === 1 ? { whiteSpace: "pre", overflow: "hidden", textOverflow: "ellipsis" } : { display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" }) : {};
  return <span class={`t${select ? " select" : ""}${className ? ` ${className}` : ""}`} title={help} style={{ fontSize: size, fontWeight: weight, color, flex: wide ? "none" : undefined, fontVariantNumeric: mono ? "tabular-nums" : undefined, textAlign: center ? "center" : undefined, fontStyle: italic ? "italic" : undefined, ...cut, ...style } as JSX.CSSProperties}>{children}</span>;
}
const TAIL = 9;
/** One line cut in the middle, so the end of a file's name still shows. */
export const Middle = ({ children, size, color, weight }: { children: string; size?: number; color?: string; weight?: number }) => <span class="middle" title={children} style={{ fontSize: size, color, fontWeight: weight }}><span>{children.slice(0, -TAIL)}</span><span>{children.slice(-TAIL)}</span></span>;
/** Small capitals over a group. */
export const Tiny = ({ children, color = C.quiet }: { children: ComponentChildren; color?: string }) => <span class="tiny" style={{ color }}>{children}</span>;
export const HRule = ({ m }: { m?: Pad }) => <div class="hrule" style={{ margin: pads(m) }} />;
export const VRule = () => <div class="vrule" />;
export const PageTitle = ({ children }: { children: ComponentChildren }) => <h1 class="page-title"><i /><span>{children}</span></h1>;
/** Text with its web addresses clickable. Never drawn as HTML. */
export const Linked = ({ text, short }: { text: string; /** Short names in place of long addresses. */ short?: boolean }) =>
  <>{linked(text).map((part, at) => (part.url ? <a key={at} href="#" title={part.url} onClick={(event) => { event.preventDefault(); event.stopPropagation(); openLink(part.url!.replace(/^http:/, "https:")); }}>{short ? part.text : part.url}</a> : part.text))}</>;
/** The Mac's glass card. */
export const Glass = ({ r = 12, style, ...props }: BoxProps) => <V {...props} r={r} class={`glass ${props.class ?? ""}`} style={style} />;

// MARK: Buttons

type PressProps = { onClick?: (event: MouseEvent) => void; disabled?: boolean; help?: string; label?: string; children?: ComponentChildren; class?: string; style?: JSX.CSSProperties; on?: boolean; onContextMenu?: (event: MouseEvent) => void };
/** A plain button: only what is inside shows. */
export const Press = ({ help, label, class: className, on, children, ...props }: PressProps) =>
  <button type="button" title={help} aria-label={label ?? (typeof children === "string" ? undefined : help)} aria-pressed={on} class={`press${className ? ` ${className}` : ""}`} {...props}>{children}</button>;
export const MiniButton = ({ icon, label, active, disabled, onClick, size = 14.5 }: { icon: string; label: string; active?: boolean; disabled?: boolean; onClick: (event: MouseEvent) => void; size?: number }) =>
  <button type="button" class="mini" title={label} aria-label={label} disabled={disabled} style={{ color: active ? C.accent : C.muted }} onClick={onClick}><Symbol name={icon} size={size} /></button>;
/** The dashboard's round 36-point button. */
export const PillButton = ({ name, icon, primary, disabled, onClick, help }: { name: string; icon: string; primary?: boolean; disabled?: boolean; onClick: (event: MouseEvent) => void; help?: string }) =>
  <button type="button" class={`pill-button${primary ? " primary" : ""}`} title={help} disabled={disabled} onClick={onClick}><Symbol name={icon} size={12} weight={2.4} />{name}</button>;
/** The round 33-point button with its icon after the words. */
export const ActionButton = ({ name, icon, primary, disabled, onClick, help }: { name: string; icon: string; primary?: boolean; disabled?: boolean; onClick: (event: MouseEvent) => void; help?: string }) =>
  <button type="button" class={`action-button${primary ? " primary" : ""}`} title={help} disabled={disabled} onClick={onClick}>{name}<Symbol name={icon} size={12} weight={2.4} /></button>;
/** A standard Mac button. `main` answers Enter, `cancel` answers Escape. */
export function Button({ children, onClick, disabled, main, cancel, danger, prominent = main, help, small }: { children: ComponentChildren; onClick: () => void; disabled?: boolean; main?: boolean; cancel?: boolean; danger?: boolean; prominent?: boolean; help?: string; small?: boolean }) {
  useKey(main ? "Enter" : cancel ? "Escape" : "", () => { if (!disabled) onClick(); });
  return <button type="button" class={`sys${prominent ? " main" : ""}${danger ? " danger" : ""}${small ? " small" : ""}`} title={help} disabled={disabled} onClick={onClick}>{children}</button>;
}
/** A rounded switch between a few choices, with the chosen one raised. `count` is a red number on it. */
export const PillSwitch = <Value extends string | number>({ options, selected, pick }: { options: { value: Value; name: string; count?: number }[]; selected: Value; pick: (value: Value) => void }) =>
  <div class="pills" role="tablist">{options.map((one) => <button type="button" role="tab" key={one.value} aria-selected={one.value === selected} class={one.value === selected ? "on" : ""} onClick={() => pick(one.value)}>{one.name}{!!one.count && <i>{one.count}</i>}</button>)}</div>;
/** The Mac's segmented control. */
export const Segments = <Value extends string | number>({ options, selected, pick, disabled }: { options: { value: Value; name: string; icon?: string }[]; selected: Value; pick: (value: Value) => void; disabled?: boolean }) =>
  <div class="segments" role="radiogroup">{options.map((one) => <button type="button" role="radio" key={one.value} disabled={disabled} aria-checked={one.value === selected} class={one.value === selected ? "on" : ""} title={one.icon ? one.name : undefined} onClick={() => pick(one.value)}>{one.icon ? <Symbol name={one.icon} size={13} /> : one.name}</button>)}</div>;
export const Toggle = ({ on, onChange, children, disabled, help }: { on: boolean; onChange: (on: boolean) => void; children?: ComponentChildren; disabled?: boolean; help?: string }) =>
  <label class="toggle" title={help}>{children}<input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(event) => onChange(event.currentTarget.checked)} /><i /></label>;
export const Checkbox = ({ on, onChange, children, disabled }: { on: boolean; onChange: (on: boolean) => void; children?: ComponentChildren; disabled?: boolean }) =>
  <label class="checkbox"><input type="checkbox" checked={on} disabled={disabled} onChange={(event) => onChange(event.currentTarget.checked)} />{children}</label>;
/** A drop-down of choices. */
export const Picker = <Value extends string | number>({ options, selected, pick, label, disabled, width }: { options: { value: Value; name: string }[]; selected: Value; pick: (value: Value) => void; label: string; disabled?: boolean; width?: number }) =>
  <span class="picker" style={{ width }}><select aria-label={label} disabled={disabled} value={String(selected)} onChange={(event) => pick(options[event.currentTarget.selectedIndex].value)}>{options.map((one) => <option key={one.value} value={String(one.value)}>{one.name}</option>)}</select><Symbol name="chevron.down" size={10} /></span>;
type FieldProps = { value: string; onInput: (text: string) => void; label: string; placeholder?: string; type?: string; focus?: boolean; onEnter?: () => void; disabled?: boolean; width?: number | string; plain?: boolean; max?: number; list?: string; style?: JSX.CSSProperties; input?: RefObject<HTMLInputElement>; min?: string; maxDay?: string };
/** One line to type in. `plain` leaves out the box. Use type="date" for a day. */
export const Field = ({ value, onInput, label, placeholder = label, type = "text", focus, onEnter, disabled, width, plain, max, list, style, input, min, maxDay }: FieldProps) => {
  const own = useRef<HTMLInputElement>(null), box = input ?? own;
  useEffect(() => { if (focus) box.current?.focus(); }, []);
  return <input ref={box} class={plain ? "plain-field" : "field"} type={type} value={value} placeholder={type === "date" ? undefined : placeholder} aria-label={label} disabled={disabled} maxLength={max} list={list} min={min} max={maxDay} spellcheck={type === "text"} autocomplete="off" style={{ width, ...style }}
    onInput={(event) => onInput(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter" && onEnter && !event.isComposing) { event.preventDefault(); event.stopPropagation(); onEnter(); } }} />;
};
/** Several lines to type in, growing with the words from `min` to `max` points. */
export const Area = ({ value, onInput, label, placeholder = label, min = 60, max = 260, focus, disabled, plain, style, onKeyDown, area }: { value: string; onInput: (text: string) => void; label: string; placeholder?: string; min?: number; max?: number; focus?: boolean; disabled?: boolean; plain?: boolean; style?: JSX.CSSProperties; onKeyDown?: (event: KeyboardEvent) => void; area?: RefObject<HTMLTextAreaElement> }) => {
  const own = useRef<HTMLTextAreaElement>(null), box = area ?? own;
  useLayoutEffect(() => { const now = box.current; if (!now) return; now.style.height = "0"; now.style.height = `${Math.min(max, Math.max(min, now.scrollHeight))}px`; }, [value, min, max]);
  useEffect(() => { if (focus) box.current?.focus(); }, []);
  return <textarea ref={box} class={plain ? "plain-field" : "field"} value={value} placeholder={placeholder} aria-label={label} disabled={disabled} style={style} onInput={(event) => onInput(event.currentTarget.value)} onKeyDown={onKeyDown} />;
};
export const SearchField = ({ value, onInput, label, width, input, h = 34 }: { value: string; onInput: (text: string) => void; label: string; width?: number | string; input?: RefObject<HTMLInputElement>; h?: number }) =>
  <label class="search-field" style={{ width, height: h }}><Symbol name="magnifyingglass" size={13} /><input ref={input} placeholder={label} aria-label={label} value={value} autocomplete="off" spellcheck={false} onInput={(event) => onInput(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Escape" && value) { event.stopPropagation(); onInput(""); } }} />
    {value && <Press label="Clear" onClick={() => onInput("")}><Symbol name="xmark.circle" size={13} /></Press>}</label>;

// MARK: Waiting

export const Spinner = ({ size = 16 }: { size?: number }) => <i class="spinner" style={{ width: size, height: size }} role="progressbar" aria-label="Working" />;
/** A soft gray shape, laid out like the content that is still loading. Put a "shimmer" class around a group. */
export const Ghost = ({ w, h = 12, r = 6 }: { w?: number; h?: number; r?: number }) => <div class="ghost" style={{ width: w ?? "100%", height: h, borderRadius: r }} />;
const GHOSTS = [150, 118, 170, 134, 160];
export const GhostLines = ({ rows = 3 }: { rows?: number }) => <V gap={15} class="shimmer" aria-label="Loading">{Array.from({ length: rows }, (_, row) => <V gap={7} key={row}><Ghost w={GHOSTS[row % GHOSTS.length]} h={13} /><Ghost w={GHOSTS[(row + 2) % GHOSTS.length] * 0.75} h={10} /></V>)}</V>;
export const GhostPage = () => <V gap={18} pad={22} grow class="shimmer" aria-label="Loading"><H justify="space-between"><Ghost w={210} h={26} r={8} /><Ghost w={120} h={30} r={9} /></H>
  <H gap={16} align="start">{[0, 1].map((side) => <V grow gap={11} key={side}>{[0, 1, 2, 3, 4, 5].map((row) => <Ghost key={row} h={52} r={11} />)}</V>)}</H></V>;

// MARK: Keys. The sheet or menu on top hears them first.

type Listener = { layer: number; key: string; run: (event: KeyboardEvent) => void };
const listeners: Listener[] = [], layers: number[] = [0];
let nextLayer = 1;
const Layer = createContext(0);
export const typingIn = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
/** Whether nothing is open over the page. */
export const nothingOpen = () => layers.length === 1;
/** "ctrl+shift+z", "Escape", "ArrowUp", "6". Ctrl stands in for the Mac's Command key. */
export const keyName = (event: KeyboardEvent) => `${event.ctrlKey || event.metaKey ? "ctrl+" : ""}${event.altKey ? "alt+" : ""}${event.shiftKey && (event.key.length > 1 || event.ctrlKey || event.metaKey) ? "shift+" : ""}${event.key.length === 1 ? event.key.toLowerCase() : event.key}`;
addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.isComposing) return;
  const name = keyName(event), top = layers[layers.length - 1], typing = typingIn(event.target);
  // Enter makes a new line in a larger box, and presses the button that has the keyboard.
  // A button behind an open sheet is left out: Enter belongs to the sheet, but not while it is still held from opening it.
  const behind = layers.length > 1 && event.target instanceof HTMLButtonElement && !event.target.closest("#over");
  if (name === "Enter" && behind && event.repeat) return event.preventDefault();
  if (name === "Enter" && !behind && (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLButtonElement)) return;
  if (typing && name.length === 1) return;
  if (typing && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ctrl+z", "ctrl+shift+z", "ctrl+y"].includes(name)) return;
  const found = [...listeners].reverse().find((one) => one.layer === top && one.key === name);
  if (found) { event.preventDefault(); found.run(event); }
});
/** Runs when these keys are pressed while this page or sheet is on top. An empty key does nothing. */
export function useKey(key: string, run: (event: KeyboardEvent) => void) {
  const layer = useContext(Layer), shown = usePageShown(), latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!key || !shown) return;
    const one: Listener = { layer, key, run: (event) => latest.current(event) };
    listeners.push(one);
    return () => { listeners.splice(listeners.indexOf(one), 1); };
  }, [key, layer, shown]);
}
/** Something open over the page. Dashboard pages drawn by Windows step aside while this is above 0. */
class Covers extends Model { count = 0; add(by: number) { this.count += by; this.changed(); } }
export const covers = new Covers();
function Over({ children }: { children: ComponentChildren }) {
  const [layer] = useState(() => nextLayer++), before = useRef<Element | null>(null);
  useLayoutEffect(() => {
    before.current = document.activeElement;
    layers.push(layer); covers.add(1);
    return () => { layers.splice(layers.indexOf(layer), 1); covers.add(-1); if (before.current instanceof HTMLElement && before.current.isConnected) before.current.focus({ preventScroll: true }); };
  }, []);
  return createPortal(<Layer.Provider value={layer}>{children}</Layer.Provider>, document.getElementById("over")!);
}

// MARK: Sheets, menus and pop-overs

function Escapes({ onClose }: { onClose: () => void }) { useKey("Escape", onClose); return null; }
/** A Mac sheet: a panel in front of the page. Escape closes it. Set `stay` while something would be lost. */
export function Sheet({ onClose, children, w, h, maxH, pad, bg = C.panel, label, stay }: { onClose: () => void; children: ComponentChildren; w?: number; h?: number; maxH?: number; pad?: Pad; bg?: string; label: string; stay?: boolean }) {
  return <Over>{!stay && <Escapes onClose={onClose} />}<div class="shade"><div class="sheet" role="dialog" aria-modal="true" aria-label={label} style={{ width: w, height: h, maxHeight: maxH, padding: pads(pad), background: bg }}>{children}</div></div></Over>;
}
/** A question with its answers. Escape is Cancel. */
export function Confirm({ title, text, action, danger, onYes, onClose, cancel = "Cancel", more }: { title: string; text?: string; action: string; danger?: boolean; onYes: () => void; onClose: () => void; cancel?: string; /** More answers. */ more?: { name: string; onClick: () => void; danger?: boolean }[] }) {
  return <Sheet onClose={onClose} label={title} w={340} pad={20}><V gap={8}><T size={14} weight={700}>{title}</T>{text && <T size={13} color={C.muted} style={{ whiteSpace: "pre-wrap" }}>{text}</T>}
    <H gap={8} pad={[10, 0, 0, 0]} justify="flex-end" wrap><Button cancel onClick={onClose}>{cancel}</Button>{more?.map((one) => <Button key={one.name} danger={one.danger} onClick={() => { onClose(); one.onClick(); }}>{one.name}</Button>)}<Button main={!danger} prominent danger={danger} onClick={() => { onClose(); onYes(); }}>{action}</Button></H></V></Sheet>;
}

type Edge = "bottom" | "top" | "trailing" | "leading";
const GAP = 6, MARGIN = 8;
/** Keeps a floating panel beside its button and inside the window. */
function useBeside(at: DOMRect, edge: Edge, deps: unknown[] = []) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = box.current;
    if (!panel) return;
    const place = () => {
      const { width, height } = panel.getBoundingClientRect();
      let x = edge === "trailing" ? at.right + GAP : edge === "leading" ? at.left - GAP - width : at.left + at.width / 2 - width / 2, y = edge === "bottom" ? at.bottom + GAP : edge === "top" ? at.top - GAP - height : at.top + at.height / 2 - height / 2;
      if (edge === "bottom" && y + height > innerHeight - MARGIN && at.top - GAP - height > MARGIN) y = at.top - GAP - height;
      if (edge === "top" && y < MARGIN) y = at.bottom + GAP;
      if (edge === "trailing" && x + width > innerWidth - MARGIN && at.left - GAP - width > MARGIN) x = at.left - GAP - width;
      panel.style.left = `${Math.max(MARGIN, Math.min(x, innerWidth - width - MARGIN))}px`;
      panel.style.top = `${Math.max(MARGIN, Math.min(y, innerHeight - height - MARGIN))}px`;
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(panel);
    return () => watch.disconnect();
  }, deps);
  return box;
}
/** A pop-over beside a button. Show it while `at` (the button's place) is set. */
export function Popover({ at, onClose, edge = "bottom", children, w, h, bg = C.panel, hovering, onMouseEnter, onMouseLeave }: { /** Opened by pointing. Nothing covers the page, or its button would think the pointer left. */ hovering?: boolean; at: DOMRect; onClose: () => void; edge?: Edge; children: ComponentChildren; w?: number; h?: number; bg?: string; onMouseEnter?: () => void; onMouseLeave?: () => void }) {
  const box = useBeside(at, edge);
  return <Over><Escapes onClose={onClose} />{!hovering && <div class="catch" onMouseDown={onClose} onContextMenu={(event) => { event.preventDefault(); onClose(); }} />}<div ref={box} class="popover" role="dialog" style={{ width: w, height: h, background: bg }} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>{children}</div></Over>;
}
/** A button's place on screen, for Popover and openMenu. */
export const placeOf = (event: { currentTarget: EventTarget | null }) => (event.currentTarget as Element).getBoundingClientRect();

export type MenuItem = "-" | { name: string; onClick?: () => void; icon?: string; checked?: boolean; disabled?: boolean; danger?: boolean; /** Only words, not a choice. */ note?: boolean; items?: MenuItem[] };
/** Leaves out what doesn't apply: menu([a && {...}, ...]). */
export const menu = (items: (MenuItem | false | null | undefined | "")[]) => items.filter((one): one is MenuItem => !!one);
class Menus extends Model { shown: { items: MenuItem[]; at: DOMRect; edge: Edge } | null = null; show(next: Menus["shown"]) { this.shown = next; this.changed(); } }
const menus = new Menus();
/** Opens a menu under a button: onClick={(event) => openMenu(event, [...])}. */
export const openMenu = (event: { currentTarget: EventTarget | null }, items: MenuItem[], edge: Edge = "bottom") => menus.show({ items, at: placeOf(event), edge });
/** The right-click menu: onContextMenu={contextMenu(() => [...])}. */
export const contextMenu = (items: () => MenuItem[]) => (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); menus.show({ items: items(), at: new DOMRect(event.clientX, event.clientY, 0, 0), edge: "bottom" }); };
function MenuList({ items, close }: { items: MenuItem[]; close: () => void }) {
  const [open, setOpen] = useState(-1), box = useRef<HTMLDivElement>(null), marks = items.some((one) => one !== "-" && one.checked !== undefined), icons = items.some((one) => one !== "-" && one.icon);
  const step = (by: number) => { const all = [...box.current!.querySelectorAll<HTMLButtonElement>(":scope > div > button:not(:disabled)")], at = all.indexOf(document.activeElement as HTMLButtonElement); all[(at + by + all.length) % all.length]?.focus(); };
  useKey("ArrowDown", () => step(1)); useKey("ArrowUp", () => step(-1));
  return <div ref={box} role="menu">{items.map((one, at) => (one === "-" ? <hr key={at} /> : one.note ? <p key={at}>{one.name}</p> : <div key={at} class="menu-item" onMouseEnter={() => setOpen(one.items ? at : -1)}>
    <button type="button" role="menuitem" class={one.danger ? "danger" : ""} disabled={one.disabled} onMouseEnter={(event) => event.currentTarget.focus()} onClick={() => { if (one.items) return setOpen(at); close(); one.onClick?.(); }}>
      {marks && <span class="mark">{one.checked && <Symbol name="checkmark" size={11} weight={2.6} />}</span>}{icons && <span class="mark">{one.icon && <Symbol name={one.icon} size={12.5} />}</span>}<span class="grow">{one.name}</span>{one.items && <Symbol name="chevron.right" size={10} />}</button>
    {one.items && open === at && <div class="menu sub"><MenuList items={one.items} close={close} /></div>}</div>))}</div>;
}
function OpenMenu({ items, at, edge }: NonNullable<Menus["shown"]>) {
  const close = () => menus.show(null), beside = useBeside(new DOMRect(at.left, at.top, at.width, at.height), edge);
  // A menu starts at its button's left side, not under its middle.
  useLayoutEffect(() => { const panel = beside.current; if (panel && edge === "bottom") panel.style.left = `${Math.max(MARGIN, Math.min(at.left, innerWidth - panel.offsetWidth - MARGIN))}px`; }, []);
  return <Over><Escapes onClose={close} /><div class="catch" onMouseDown={close} onContextMenu={(event) => { event.preventDefault(); close(); }} /><div ref={beside} class="menu"><MenuList items={items} close={close} /></div></Over>;
}
/** Drawn once, by the app. */
export const MenuLayer = () => { const { shown } = useModel(menus); return shown && <OpenMenu key={`${shown.at.x},${shown.at.y}`} {...shown} />; };

// MARK: Dragging

const DRAG = "application/x-everwood";
/** Put on something that can be dragged: {...draggable(order.id)}. */
export const draggable = (id: string, on = true) => (on ? { draggable: true, onDragStart: (event: DragEvent) => { event.stopPropagation(); event.dataTransfer!.setData(DRAG, id); event.dataTransfer!.effectAllowed = "move"; } } : {});
/** Where something can be dropped. `over` is true while it would land here. Files count only when `files` is given. */
export function useDrop({ drop, files }: { drop?: (id: string) => void; files?: (files: File[]) => void }) {
  const [over, setOver] = useState(false), depth = useRef(0);
  const takes = (event: DragEvent) => !!((drop && event.dataTransfer?.types.includes(DRAG)) || (files && event.dataTransfer?.types.includes("Files")));
  const spot = {
    onDragEnter: (event: DragEvent) => { if (takes(event)) { event.preventDefault(); event.stopPropagation(); depth.current++; setOver(true); } },
    onDragOver: (event: DragEvent) => { if (takes(event)) { event.preventDefault(); event.stopPropagation(); } },
    onDragLeave: (event: DragEvent) => { if (takes(event) && --depth.current <= 0) { depth.current = 0; setOver(false); } },
    onDrop: (event: DragEvent) => { if (!takes(event)) return; event.preventDefault(); event.stopPropagation(); depth.current = 0; setOver(false); const id = event.dataTransfer!.getData(DRAG); if (id) drop?.(id); else if (event.dataTransfer!.files.length) files?.([...event.dataTransfer!.files]); },
  };
  return { over, spot };
}
/** Lets the person choose files. Empty when they changed their mind. */
export const chooseFiles = (accept: string, many = false) => new Promise<File[]>((done) => {
  const input = Object.assign(document.createElement("input"), { type: "file", accept, multiple: many });
  input.onchange = () => done([...(input.files ?? [])]);
  input.oncancel = () => done([]);
  input.click();
});
/** The line between two panels. Drag it to resize, double-click it to reset. */
export function PanelEdge({ width, shown, range, standard, onChange }: { width: number; shown: number; range: [number, number]; standard: number; onChange: (width: number) => void }) {
  const from = useRef<{ x: number; width: number } | null>(null), STEP = 20, fit = (next: number) => Math.min(range[1], Math.max(range[0], next));
  return <div class="edge" role="separator" aria-orientation="vertical" aria-label="Resize panel" aria-valuenow={Math.round(shown)} tabIndex={0} title="Drag to resize. Double-click to reset." onDblClick={() => onChange(standard)}
    onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); onChange(fit(width + (event.key === "ArrowLeft" ? -STEP : STEP))); } }}
    onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); from.current = { x: event.clientX, width: shown }; }} onPointerMove={(event) => { if (from.current) onChange(fit(from.current.width + event.clientX - from.current.x)); }} onPointerUp={() => { from.current = null; }}><i /></div>;
}
export { Symbol };
