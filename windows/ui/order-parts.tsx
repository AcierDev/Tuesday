// The small pieces that show an order: its marks, pictures and the card beside its name.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { JSX } from "preact";
import { photos } from "./board.ts";
import { artwork, catalogPhoto, company, conversationOf, crewNotes, customer, daysLeft, dueKey, dueLabel, hangsVertical, isTouchUpKit, messageDesign, panel, receipt, stateCode, tidyNotes, working, type Order, type Stage } from "./orders.ts";
import { days } from "./days.ts";
import { C, H, hex, T, V } from "./kit.tsx";
import { Model, useModel } from "./model.ts";
import { openLink } from "./native.ts";
import { nav } from "./nav.ts";
import { inbox } from "./shelves.ts";
import { store } from "./store.ts";
import { Symbol } from "./symbols.tsx";

export const STAGE_TINT: Record<Stage, string> = { New: hex(0x9ca3af), "On Deck": hex(0xeab308), Packaging: hex(0xef4444), "At The Door": hex(0xbef264), Done: hex(0x22a34a) };
/** The dashboard's paint colors for each design, left to right. */
const BLENDS: Record<string, number[]> = { "Coastal Dream": [0xB0744A, 0xD1AA8A, 0xA9B4A5, 0x6E7F83, 0x7C9DAD, 0x3E6974, 0x21394B], "Tidal": [0xC6CACA, 0x7F8486, 0x77919D, 0x567E8B, 0x194A51, 0x21394B], "Oceanic Harmony": [0x21394B, 0x3E6974, 0x7C9DAD, 0x92A099, 0x7C9DAD, 0x3E6974, 0x21394B], "Timberline": [0x4F3426, 0x967A6A, 0xBBA595, 0xD9CDC3, 0xBBA595, 0x967A6A, 0x4F3426], "Amber": [0x4F3426, 0x824E37, 0xB46848, 0xAA8778, 0xA0A5A7, 0xD0D2D3, 0xFFFFFF], "Sapphire": [0xD9ED92, 0x76C893, 0x34A0A4, 0x1A759F, 0x184E77], "Winter": [0x015D87, 0x289EC4, 0xB7DFE8, 0x289EC4, 0x015D87], "Forest": [0xFFFFFF, 0xC6CACA, 0xA5ADA6, 0x7B8476, 0x414035, 0x281A13, 0x000000], "Autumn": [0xA82E33, 0xE16F3E, 0xF4A045, 0xE16F3E, 0xA82E33], "Elemental": [0x44484D, 0x72777C, 0xB5B3A8, 0xE4CEAC, 0xD2B084, 0xC19763], "Abyss": [0x22394A, 0x4B7083, 0x7C9DAD, 0xC5C9C0, 0xEFE5D3, 0xC5C9C0, 0x7C9DAD, 0x4B7083, 0x22394A], "Spectrum": [0x01717E, 0x4DA6B2, 0xA6D0D6, 0xD4D8D7, 0xBDB4D4, 0x968DB8, 0x4D426E], "Aloe": [0xC6D5C9, 0x91AF9D, 0x61826C, 0x3D5541], "Mirage": [0x708D9E, 0x90A0A6, 0xB1A290, 0xA18D7D], "Amethyst": [0xB0D9E8, 0x419AB7, 0x6289C6, 0x4E4E8C, 0x413D6D], "Brisket": [0xF5E0BE, 0xD99D6B, 0xC37A65, 0x855F69, 0x525E6D, 0x21394B], "Nevada": [0xF6EEDD, 0xE2A573, 0xBA5D32, 0x723B24, 0x2B1F16], "Mint": [0x0C6170, 0x37BEB0, 0xACE6E2, 0xDBF5F0, 0xACE6E2, 0x37BEB0, 0x0C6170] };
/** A design's colors as a background. */
export const designBlend = (design: string) => `linear-gradient(90deg, ${(BLENDS[design.replace(/^Striped /, "")] ?? [0x4b5563, 0x1f2937]).map((color) => hex(color)).join(", ")})`;
/** One color per panel height, as on the dashboard. Custom heights take the nearest one. */
const HEIGHTS = [[6, 0x0891b2], [7, 0x0891b2], [10, 0x059669], [12, 0xd97706], [16, 0xe11d48]];
export function sizeColor(size: string) {
  if (size.includes('"')) return hex(0x4a2e1b);
  const height = panel(size)?.height;
  return height ? hex(HEIGHTS.reduce((best, one) => (Math.abs(one[0] - height) < Math.abs(best[0] - height) ? one : best))[1], 0.85) : hex(0x0284c7, 0.8);
}

/** A small mark on an order. Notes from the crew always show, even when other marks run out of room. */
export type Tag = { text: string; icon?: string; tint: number; ink: number; keeps?: boolean; /** A sentence reads as plain text, so the short marks and the name stand out. */ quiet?: boolean };
/** An instruction in the crew's own words. Common ones have their own color. */
export function noteTag(words: string): Tag {
  const text = words.slice(0, 1).toUpperCase() + words.slice(1);
  switch (words.toLowerCase()) {
    case "rushed": return { text, icon: "bolt.fill", tint: 0xef4444, ink: 0xfca5a5 };
    case "semi-rushed": return { text, icon: "bolt", tint: 0xf97316, ink: 0xfdba74 };
    case "local": return { text, icon: "mappin", tint: 0x14b8a6, ink: 0x5eead4 };
    case "custom": return { text, icon: "paintbrush.fill", tint: 0xa855f7, ink: 0xd8b4fe };
    case "center fade": return { text, tint: 0x06b6d4, ink: 0x67e8f9 };
    case "woodform": return { text: "WoodForm", tint: 0xc08457, ink: 0xf0c9a4 };
    case "vertical": return { text: "Vertical", icon: "arrow.up.and.down", tint: 0x3b82f6, ink: 0x93c5fd };
    default: return words.includes(" ") ? { text, tint: 0x94a3b8, ink: 0x94a3b8, quiet: true } : { text, tint: 0x818cf8, ink: 0xc7d2fe };
  }
}
/** `plan` is "TODAY" or "TOMORROW" when the planner has it then. */
export function tagsOf(order: Order, plan?: string): Tag[] {
  const all: Tag[] = [];
  if (plan) all.push(plan === "TODAY" ? { text: "Today", icon: "sun.max.fill", tint: 0xf59e0b, ink: 0xfcd34d } : { text: "Tomorrow", icon: "calendar", tint: 0x0ea5e9, ink: 0x7dd3fc });
  if (isTouchUpKit(order)) all.push({ text: "Touch-up kit", icon: "paintbrush.pointed.fill", tint: 0x34d399, ink: 0x6ee7b7 });
  // Sentences first, so the short marks fill the line after them.
  const notes = crewNotes(order).filter((note) => note.toLowerCase() !== "vertical");
  all.push(...[...notes.filter((note) => note.includes(" ")), ...notes.filter((note) => !note.includes(" "))].map((note) => ({ ...noteTag(note), keeps: true })));
  if (stateCode(order)) all.push({ text: stateCode(order), tint: 0x94a3b8, ink: 0xcbd5e1 });
  if (working(order)) all.push({ text: "WIP", icon: "hammer.fill", tint: 0xf59e0b, ink: 0xfcd34d });
  if (order.etsyImportReview === true) all.push({ text: "Check Etsy import", icon: "exclamationmark.circle", tint: 0xd946ef, ink: 0xf0abfc });
  if (company(order) === "WoodForm") all.push(noteTag("woodform")); else if (company(order) === "Sheppit") all.push({ text: "Sheppit", tint: 0x94a3b8, ink: 0xfef3c7 });
  if (hangsVertical(order)) all.push(noteTag("vertical"));
  // The same word can come from the name and from the shop.
  const seen = new Set<string>();
  return all.filter(({ text }) => !seen.has(text.toLowerCase()) && !!seen.add(text.toLowerCase()));
}
export const TagChip = ({ tag, lines = 2 }: { tag: Tag; lines?: number }) =>
  <span class={`tag${tag.quiet ? " quiet" : ""}`} data-keeps={tag.keeps} style={{ color: hex(tag.ink), ...(tag.quiet ? {} : { background: hex(tag.tint, 0.17), boxShadow: `inset 0 0 0 1px ${hex(tag.tint, 0.28)}` }) }}>{tag.icon && <Symbol name={tag.icon} size={9} weight={2.4} style={{ opacity: 0.85, marginTop: 2 }} />}<T lines={lines}>{tag.text}</T></span>;
/** Opens the conversation an order's details came from: in the inbox when it's there, otherwise on Etsy. Never goes by name alone. */
function MessageLink({ order }: { order: Order }) {
  useModel(store);
  const number = receipt(order), thread = number && store.sees("inbox") ? store.threads.find((one) => one.receipt === number) : undefined, link = conversationOf(order), help = `Open the message from ${customer(order) || "the customer"}`;
  if (!thread && !link) return null;
  return <button type="button" class="tag-link" title={help} aria-label={help} onKeyDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); hoverCard.hide(); if (thread) { inbox.jump(thread.id); nav.go("inbox"); } else openLink(link); }}><Symbol name="bubble.left" size={11} weight={2.4} /></button>;
}
const fitting = new WeakMap<Element, { lines: number; width: number }>();
/** Fits the marks of every row that changed width in one go, before they are drawn. Measuring row by row makes the page work out its layout again for each. */
const fitter = new ResizeObserver((all) => {
  const rows = all.flatMap(({ target, contentRect: { width } }) => { const one = fitting.get(target); if (!one || !width || one.width === width) return []; one.width = width; return [{ chips: [...target.children] as HTMLElement[], lines: one.lines }]; });
  for (const { chips } of rows) for (const chip of chips) if (chip.style.display) chip.style.display = "";
  const over = rows.filter(({ chips, lines }) => new Set(chips.map((chip) => chip.offsetTop)).size > lines);
  for (const { chips, lines } of over) {
    let tops: number[] = [];
    for (const chip of chips) { if (!tops.includes(chip.offsetTop)) tops = [...tops, chip.offsetTop]; if (tops.length > lines && !chip.dataset.keeps) { chip.style.display = "none"; tops = tops.slice(0, lines); } }
  }
});
/** The marks under a name. Marks past the last line are left out unless they keep their place. The card beside the name shows them all. */
export function OrderTags({ order, plan, lines = 2 }: { order: Order; plan?: string; lines?: number }) {
  const tags = tagsOf(order, plan), box = useRef<HTMLDivElement>(null), key = tags.map((tag) => tag.text).join("|"), first = tags.find((tag) => tag.quiet);
  useLayoutEffect(() => {
    const row = box.current;
    if (!row || lines === Infinity) return;
    fitting.set(row, { lines, width: 0 });
    fitter.observe(row);
    return () => fitter.unobserve(row);
  }, [key, lines]);
  return tags.length ? <div class="tags" ref={box}>{tags.map((tag) => { const chip = <TagChip key={tag.text} tag={tag} lines={lines === Infinity ? undefined : lines} />; return tag === first ? <span key={tag.text} class="tag-note" data-keeps><MessageLink order={order} />{chip}</span> : chip; })}</div> : null;
}

/** A catalog picture of the design, never the customer's own file. */
export function DesignPhoto({ order, large }: { order: Order; large?: boolean }) {
  const file = catalogPhoto(order);
  if (!file) return null;
  const name = messageDesign(order);
  return <span class="reveal" title={`${name} · Catalog photo`} style={{ position: "relative", flex: "none", width: large ? 184 : 44, maxWidth: "100%", height: large ? 111 : 33 }}>
    <img src={`./designs/${file}`} alt={`${name} catalog photo`} loading="lazy" draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: large ? 8 : 5, display: "block" }} />
    {large && <span style={{ position: "absolute", right: 5, bottom: 5, padding: "2px 6px", borderRadius: 99, fontSize: 10, fontWeight: 500, color: "#fff", background: "rgb(0 0 0 / 65%)" }}>Catalog</span>}</span>;
}
/** A round customer picture. Shows nothing until it has loaded, so what is underneath stays visible. */
export function BuyerPicture({ url, size }: { url: string; size: number }) {
  const [ready, setReady] = useState("");
  return <img src={url} alt="" referrerpolicy="no-referrer" draggable={false} onLoad={() => setReady(url)} onError={() => setReady("")} style={{ width: size, height: size, flex: "none", borderRadius: "50%", objectFit: "cover", boxShadow: "0 0 0 1px rgb(255 255 255 / 18%)", opacity: ready === url ? 1 : 0, display: "block" }} />;
}
/** The customer's picture beside an order. Takes no room when there isn't one. */
export function OrderPhoto({ order, size = 26 }: { order: Order; size?: number }) { useModel(photos); const url = photos.forOrder(order); return url ? <BuyerPicture url={url} size={size} /> : null; }

// MARK: Pills: the name, design, size and days left

/** The first two words stand out; the rest is fainter. */
export function OrderTitle({ order, lines = 2 }: { order: Order; lines?: number }) {
  const words = (customer(order) || "Unnamed order").split(" ").filter(Boolean), rest = words.slice(2).join(" ");
  return <T size={14} weight={500} lines={lines}>{words.slice(0, 2).join(" ")}{rest && <span style={{ color: "rgb(255 255 255 / 60%)" }}> {rest}</span>}</T>;
}
export const DesignPill = ({ name, lines = 1 }: { name: string; lines?: number }) =>
  <span class="order-pill" style={{ padding: "3px 11px", textShadow: "0 1px 1px rgb(0 0 0 / 40%)" }}><i style={{ background: designBlend(name), opacity: 0.8 }} /><T lines={lines} center>{name}</T></span>;
const DOTS = { inches: 6, size: 2, step: 3 };
/** The panel size with the dashboard's little dot grid. */
export function SizePill({ size }: { size: string }) {
  const found = panel(size), columns = found ? Math.max(2, Math.round(found.width / DOTS.inches)) : 0, rows = found ? Math.max(1, Math.round(found.height / DOTS.inches)) : 0;
  return <span class="order-pill" style={{ padding: "0 10px", height: 24, gap: 6, background: sizeColor(size), textShadow: "0 1px 1px rgb(0 0 0 / 35%)" }}>
    {found && <svg width={columns * DOTS.step - 1} height={rows * DOTS.step - 1} aria-hidden="true" style={{ flex: "none", filter: "drop-shadow(0 1px 1px rgb(0 0 0 / 35%))" }}>{Array.from({ length: columns * rows }, (_, at) => <circle key={at} cx={at % columns * DOTS.step + DOTS.size / 2} cy={Math.floor(at / columns) * DOTS.step + DOTS.size / 2} r={DOTS.size / 2} fill="rgb(255 255 255 / 95%)" />)}</svg>}
    <T lines={1}>{size}</T></span>;
}
const DUE = { soonDays: 3, weeksFrom: 14 };
/** Days left, colored by how soon it is due. The planner counts from the day the work is planned for. */
export function DueMark({ order, from }: { order: Order; from?: string }) {
  const left = (from && dueKey(order) ? days.between(from, dueKey(order)) : null) ?? daysLeft(order), weeks = (left ?? 0) >= DUE.weeksFrom;
  const tint = order.onHold ? hex(0x64748b, 0.8) : hex(left === null ? 0x475569 : left < 0 ? 0xef4444 : left <= DUE.soonDays ? 0xeab308 : weeks ? 0x3b82f6 : 0x22c55e, 0.7);
  return <span class="due-mark" style={{ background: tint, padding: weeks ? "2px 6px" : "3px 6px" }}><span style={{ display: "flex", alignItems: "center", gap: 3, fontSize: weeks ? 15 : 13 }}>{order.onHold && <Symbol name="pause.fill" size={8} />}{left === null ? "–" : weeks ? Math.round(left / 7) : left}</span>{weeks && <small>Weeks</small>}</span>;
}

// MARK: The card that shows everything written on an order while the pointer rests on its name

const HOVER = { waitMs: 260, lingerMs: 160, width: 384, gap: 8, edge: 12, narrow: 900, share: 0.65 };
class Hover extends Model {
  shown: { order: Order; at: DOMRect } | null = null;
  private timer = 0;
  enter(order: Order, at: DOMRect, buttons: number) { clearTimeout(this.timer); if (!buttons) this.timer = window.setTimeout(() => { this.shown = { order, at }; this.changed(); }, HOVER.waitMs); }
  /** Gives the pointer time to reach the card, so long notes can be scrolled. */
  leave() { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.hide(), HOVER.lingerMs); }
  keep() { clearTimeout(this.timer); }
  hide() { clearTimeout(this.timer); if (this.shown) { this.shown = null; this.changed(); } }
}
export const hoverCard = new Hover();
addEventListener("mousedown", (event) => { if (!(event.target as Element).closest?.(".hover-card")) hoverCard.hide(); }, true);
addEventListener("wheel", (event) => { if (!(event.target as Element).closest?.(".hover-card")) hoverCard.hide(); }, { capture: true, passive: true });
/** Put on an order's name: {...showsFullText(order)}. */
export const showsFullText = (order: Order) => ({
  onMouseEnter: (event: JSX.TargetedMouseEvent<HTMLElement>) => hoverCard.enter(order, event.currentTarget.getBoundingClientRect(), event.buttons), onMouseLeave: () => hoverCard.leave(),
});
/** Drawn once over the dashboard: to the right of the name, or under it when the window is narrow. */
export function HoverLayer() {
  const { shown } = useModel(hoverCard), card = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null);
  useEffect(() => () => hoverCard.hide(), []);
  useLayoutEffect(() => {
    if (!shown || !card.current || !page.current) return;
    const area = page.current.getBoundingClientRect(), { height } = card.current.getBoundingClientRect(), { at } = shown, under = area.width < HOVER.narrow;
    const x = under ? at.left : at.right + HOVER.gap, y = under ? at.bottom + HOVER.gap : at.top + at.height / 2 - height / 2, fits = !under || y + height <= area.bottom - HOVER.edge, clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
    card.current.style.left = `${clamp(x, area.left + HOVER.edge, area.right - HOVER.width - HOVER.edge)}px`;
    card.current.style.top = `${clamp(fits ? y : at.top - HOVER.gap - height, area.top + HOVER.edge, area.bottom - height - HOVER.edge)}px`;
  }, [shown]);
  const order = shown?.order;
  return <div ref={page} style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 5 }}>{order && <div ref={card} key={order.id} class="hover-card" style={{ width: HOVER.width, maxHeight: `${HOVER.share * 100}vh` }} onMouseEnter={() => hoverCard.keep()} onMouseLeave={() => hoverCard.leave()}><OrderCard order={order} /></div>}</div>;
}
function OrderCard({ order }: { order: Order }) {
  const facts = [artwork(order), order.onHold ? "Due date paused" : dueLabel(order) && `Due ${dueLabel(order)}`].filter(Boolean).join(" · "), notes = tidyNotes(order);
  return <V gap={12} pad={16} class="select"><V gap={3}><T size={17} weight={600}>{customer(order) || "Unnamed order"}</T>{facts && <T size={13} color={C.muted}>{facts}</T>}</V>
    <OrderTags order={order} lines={Infinity} />
    {!!notes.length && <V gap={7} pad={13} r={10} bg={hex(0x1e293b, 0.7)}><H gap={6} color={C.muted}><Symbol name="note.text" size={12} /><T size={12} weight={600}>Notes</T></H>
      <T size={14.5} style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, overflowWrap: "anywhere" }}>{notes.map((part, at) => (part.url ? <a key={at} href="#" title={part.url} onClick={(event) => { event.preventDefault(); openLink(part.url!.replace(/^http:/, "https:")); }}>{part.text}</a> : part.text))}</T></V>}</V>;
}
