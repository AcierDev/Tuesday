// The shop tools (ToolsView.swift): Quick Labels, Setup Utility, Custom Art Calculator and Deleted Orders.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { askDesk } from "./ask.ts";
import { board } from "./board.ts";
import { days } from "./days.ts";
import { C, chooseFiles, Confirm, Ghost, GhostLines, Glass, H, hex, HRule, Middle, MiniButton, PageTitle, PillButton, PillSwitch, Press, Spacer, Spinner, Symbol as Icon, T, useDrop, V } from "./kit.tsx";
import { Model, useModel } from "./model.ts";
import { send, sendForBytes, uploadForm } from "./native.ts";
import { allowed, atSignOut, nav } from "./nav.ts";
import { DesignPill, SizePill } from "./order-parts.tsx";
import { artwork, customer, deletedOn, DESIGNS as DESIGN_NAMES, dueLabel, panel, SIZES, stageOf, type Order } from "./orders.ts";
import { PAPER, printHtml, printPdfs, printPicture } from "./print.ts";
import { labelFile, PREVIEW_PIXELS, printWords, wordSheets, type LabelFile } from "./sheets.ts";
import { ART, artLabel, artQuote, backboardLabel, boardFor, BUILDS, boxText, calculatorLabel, convert, counted, DESIGNS, inches, money, numberIn, packagingLabel, QUICK, spread, spreadNote, wholeIn, type Box } from "./shop.ts";

const CUSTOM = "Custom", USUAL_PRICE = String(ART.price), LARGEST = 25 * 1024 * 1024, MB = 1_000_000, LABELS = "/api/quick-labels", ITEMS = "/api/items";
const SETTLE_MS = 120, LABEL_INCHES = 6, PREVIEW = 300, MOST_FOUND = 8, RECENT_MS = 30 * 86_400_000, ASK_ROOM = 80, WIDTH = { quick: 1180, deleted: 860, sizes: 215, form: 620 };
const CANT_PRINT = "Couldn’t print. Check the printer and try again.", CHECK = "check the connection and try again.";
/** A picture or PDF saved for every computer. */
type SavedLabel = { key: string; filename: string; uploadedAt?: string | null };
const isPdf = (name: string) => name.toLowerCase().endsWith(".pdf");
const stamp = (at: number | string) => `${days.label(days.of(at), { month: "short", day: "numeric", year: "numeric" })} at ${days.clock(at)}`;

const START = {
  // Calculator
  height: "36", width: "60", feet: false, price: USUAL_PRICE, artSize: CUSTOM,
  // Setup utility
  design: DESIGN_NAMES[0], size: "28 x 16", across: "28", up: "16", order: null as Order | null, boxes: null as Record<string, Box[]> | null, boxesFailed: false,
  /** The request it last opened with. */
  asked: null as Record<string, string> | null,
  // Quick label
  text: "", wide: false, count: 1, picked: null as { key: string; name: string; file: LabelFile } | null, saved: null as SavedLabel[] | null, savedFailed: false, uploading: false,
  // Deleted orders
  deleted: null as Order[] | null, deletedFailed: false,
  notice: "",
};
type Start = typeof START;
interface ToolsDesk extends Start {}
/** What the shop tools hold between visits. */
class ToolsDesk extends Model {
  busy = new Set<string>(); restoring = new Set<string>();
  private visit = 0;
  constructor() { super(); Object.assign(this, START); }
  set(change: Partial<Pick<ToolsDesk, "height" | "width" | "feet" | "price" | "artSize" | "design" | "text" | "wide" | "count" | "picked" | "notice">>) { Object.assign(this, change); this.changed(); }
  /** Nothing comes back if the person signed out meanwhile. */
  private async ask<T>(path: string, options: Parameters<typeof send>[1] = {}) { const { visit } = this, reply = await send<T & { error?: string }>(path, options); return visit === this.visit ? reply : null; }
  print(work: Promise<void>) { work.catch(() => this.set({ notice: CANT_PRINT })); }

  choose(size: string) { this.size = size; const found = panel(size); if (found) { this.across = String(found.width); this.up = String(found.height); } this.changed(); }
  measure(change: { across?: string; up?: string }) { Object.assign(this, change); const typed = `${this.across.trim()} x ${this.up.trim()}`; this.size = SIZES.includes(typed) ? typed : CUSTOM; this.changed(); }
  use(order: Order | null) { this.order = order; if (order?.design) this.design = order.design; if (order?.size) this.choose(order.size); this.changed(); }
  open(query: Record<string, string>) { this.asked = query; this.order = null; if (DESIGNS[query.design]) this.design = query.design; if (SIZES.includes(query.size)) this.choose(query.size); this.changed(); }
  async loadBoxes() {
    if (!(["Orders", "Quick label", "Shipping and Etsy settings"] as const).some(allowed)) { this.boxes = {}; return this.changed(); }
    const reply = await this.ask<{ boxPresetsBySize: Record<string, Box[]> }>("/api/settings/shipping");
    if (!reply) return;
    if (reply.status === 200 && reply.data?.boxPresetsBySize) { this.boxes = reply.data.boxPresetsBySize; this.boxesFailed = false; } else this.boxesFailed = !this.boxes;
    this.changed();
  }

  async loadSaved() {
    const reply = await this.ask<{ items: SavedLabel[] }>(LABELS);
    if (!reply) return;
    this.savedFailed = !(reply.status === 200 && Array.isArray(reply.data?.items));
    if (!this.savedFailed) this.saved = reply.data!.items;
    this.changed();
  }
  async upload(file?: File) {
    if (!file || this.uploading) return;
    if (file.size > LARGEST) return this.set({ notice: `That file is ${(file.size / MB).toFixed(1)} MB. The limit is 25 MB.` });
    const { visit } = this, pdf = file.type === "application/pdf" || isPdf(file.name), bytes = await file.arrayBuffer().then((data) => new Uint8Array(data), () => null);
    if (!bytes) return this.set({ notice: "Couldn’t read that file." });
    const made = pdf || file.type.startsWith("image/") ? await labelFile(bytes, pdf, file.type) : null;
    if (visit !== this.visit || this.uploading) return;
    if (!made) return this.set({ notice: "Please choose an image or PDF file." });
    this.uploading = true; this.changed();
    const reply = await this.ask<SavedLabel>(LABELS, { method: "POST", ...uploadForm({}, { field: "file", name: file.name, type: pdf ? "application/pdf" : file.type, bytes }) });
    this.uploading = false;
    if (!reply) return this.changed();
    if (reply.status !== 200 || !reply.data?.key) return this.set({ notice: `Upload failed: ${reply.data?.error ?? CHECK}` });
    this.set({ notice: "", picked: { key: reply.data.key, name: reply.data.filename, file: made } });
    await this.loadSaved();
  }
  /** One at a time for each saved label. */
  private async busily(key: string, run: () => Promise<void>) { if (this.busy.has(key)) return; this.busy.add(key); this.changed(); await run(); this.busy.delete(key); this.changed(); }
  printSaved(label: SavedLabel) {
    return this.busily(label.key, async () => {
      const { visit } = this, bytes = await sendForBytes(LABELS, { key: label.key }), file = bytes && await labelFile(bytes, isPdf(label.filename));
      if (visit !== this.visit) return;
      if (!file) return this.set({ notice: `Couldn’t get “${label.filename}”. Try again.` });
      this.set({ notice: "" }); this.printFile(file);
    });
  }
  /** On 4×6 paper, turned to suit it. */
  printFile(file: LabelFile) { this.print(file.pdf ? printPdfs([file.pdf], PAPER.label) : printPicture(file.pages[0])); }
  remove(label: SavedLabel) {
    return this.busily(label.key, async () => {
      const reply = await this.ask(LABELS, { method: "DELETE", query: { key: label.key } });
      if (!reply) return;
      if (reply.status !== 200) return this.set({ notice: `Delete failed: ${reply.data?.error ?? CHECK}` });
      this.saved = this.saved?.filter((one) => one.key !== label.key) ?? null;
      this.set({ notice: "", picked: this.picked?.key === label.key ? null : this.picked });
    });
  }

  async loadDeleted() {
    const reply = await this.ask<Order[]>(ITEMS, { query: { deletedOnly: "true" } });
    if (!reply) return;
    if (reply.status === 200 && Array.isArray(reply.data)) { this.deletedFailed = false; this.deleted = [...reply.data as Order[]].sort((a, b) => (deletedOn(b) ?? 0) - (deletedOn(a) ?? 0)); } else this.deletedFailed = !this.deleted;
    this.changed();
  }
  async restore(order: Order) {
    if (this.restoring.has(order.id)) return;
    this.restoring.add(order.id); this.changed();
    const reply = await this.ask(ITEMS, { method: "PATCH", json: { id: order.id, updates: { deleted: false } } });
    this.restoring.delete(order.id); this.changed();
    if (!reply) return;
    if (reply.status !== 200) return this.set({ notice: `Couldn’t restore “${customer(order)}”. Try again.` });
    this.deleted = this.deleted?.filter((one) => one.id !== order.id) ?? null;
    this.set({ notice: "" }); board.refresh();
  }
  clear() { this.visit++; Object.assign(this, START); this.busy.clear(); this.restoring.clear(); this.changed(); }
}
const desk = new ToolsDesk();
atSignOut(() => desk.clear());

// MARK: Shared pieces

/** A tool page: the title bar, then content that scrolls clear of the Ask button. */
function ToolPage({ title, side, children }: { title: string; side?: ComponentChildren; children: ComponentChildren }) {
  useModel(desk);
  useEffect(() => () => { desk.notice = ""; }, []);
  return <V grow><H gap={13} h={58} pad={[0, 20]} bg={C.header} class="tl-head"><PageTitle>{title}</PageTitle><Spacer />{side}</H>
    {desk.notice && <H gap={8} pad={[9, 20]} size={13.5} color={C.amber} bg={hex(0xffbf70, 0.07)}><T>{desk.notice}</T><Spacer /><Press class="tl-line" onClick={() => desk.set({ notice: "" })}>Dismiss</Press></H>}
    <div class="grow scroll" style={{ padding: `16px 16px ${16 + (askDesk.allowed ? ASK_ROOM : 0)}px` }}>{children}</div></V>;
}
const ToolCard = ({ title, note, side, children, w }: { title: string; note?: string; side?: ComponentChildren; children: ComponentChildren; w?: number }) =>
  <Glass r={16} pad={18} gap={15} style={w ? { width: w, flex: "none" } : { flex: "1 1 0", minWidth: 0 }}><H align="start" gap={8}><V gap={3}><T size={16} weight={600}>{title}</T>{note && <T size={12.5} color={C.quiet}>{note}</T>}</V><Spacer />{side}</H>{children}</Glass>;
const Named = ({ name, children, fixed }: { name: string; children: ComponentChildren; fixed?: boolean }) => <V gap={7} grow={!fixed} style={fixed ? { flex: "none" } : { flexBasis: "auto" }}><T size={13} weight={500} color={C.muted}>{name}</T>{children}</V>;
const NumberBox = ({ name, text, onInput, lead, width }: { name: string; text: string; onInput: (text: string) => void; lead?: string; width?: number }) =>
  <label class="tl-box" style={{ width }}>{lead && <T color={C.quiet}>{lead}</T>}<input class="plain-field" aria-label={name} placeholder={name} value={text} onInput={(event) => onInput(event.currentTarget.value)} /></label>;
export const PrintButton = ({ name = "Print Label", full, disabled, onClick }: { name?: string; full?: boolean; disabled?: boolean; onClick: () => void }) =>
  <button type="button" class={`tl-print${full ? " full" : ""}`} disabled={disabled} onClick={onClick}><Icon name="printer" size={full ? 15 : 13} />{name}</button>;
const Pills = ({ children }: { children: ComponentChildren }) => <div class="tl-pills">{children}</div>;
const Pick = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ComponentChildren }) => <button type="button" class={`tl-pick${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}>{children}</button>;
const Retry = ({ text, again }: { text: string; again: () => void }) => <H gap={10} size={13.5} color={C.amber}><T>{text}</T><Press class="tl-line" onClick={again}>Try again</Press></H>;
const Quiet = ({ children }: { children: ComponentChildren }) => <T size={13.5} color={C.quiet}>{children}</T>;

// MARK: Calculator

export function CalculatorView() {
  useModel(desk);
  const typed = numberIn(desk.price), price = typed !== null && typed >= 0 ? typed : ART.price, quote = artQuote(desk.height, desk.width, desk.feet, price);
  const pick = (size: string) => { const side = inches(size); desk.set({ artSize: size, ...(side && { width: String(side.width), height: String(side.height), feet: false }) }); };
  const row = (name: string, value: string) => <H gap={12} size={13.5}><T color={C.muted}>{name}</T><Spacer /><T mono>{value}</T></H>, pill = (size: string) => <Pick key={size} on={desk.artSize === size} onClick={() => pick(size)}><SizePill size={size} /></Pick>;
  return <ToolPage title="Custom Art Calculator"><H gap={16} align="start" justify="center">
    <ToolCard title="Standard Sizes" w={WIDTH.sizes}><V gap={7}>{SIZES.map((size) => { const side = inches(size)!; return <button type="button" key={size} class={`tl-size${desk.artSize === size ? " on" : ""}`} aria-pressed={desk.artSize === size} onClick={() => pick(size)}><SizePill size={size} /><T size={12} color={C.muted} lines={1}>{artLabel(size)} · {money(artQuote(String(side.height), String(side.width), false, price)?.total ?? 0)}</T></button>; })}</V></ToolCard>
    <V gap={16} grow maxW={WIDTH.form} class="tl-stack">
      <ToolCard title="Custom Art Request" note="Enter the dimensions for your custom art piece">
        <Named name="Select Size"><Pills>{[CUSTOM, ...SIZES].map(pill)}</Pills></Named><Named name="Shepit"><Pills>{ART.shepit.map(pill)}</Pills></Named>
        <H gap={13} align="start"><Named name="Height"><NumberBox name="Height" text={desk.height} onInput={(height) => desk.set({ height, artSize: CUSTOM })} /></Named><Named name="Width"><NumberBox name="Width" text={desk.width} onInput={(width) => desk.set({ width, artSize: CUSTOM })} /></Named>
          <Named name="Unit" fixed><PillSwitch options={[{ value: "in", name: "Inches" }, { value: "ft", name: "Feet" }]} selected={desk.feet ? "ft" : "in"} pick={(unit) => { const feet = unit === "ft"; if (feet !== desk.feet) desk.set({ height: convert(desk.height, feet), width: convert(desk.width, feet), feet }); }} /></Named></H>
        <T size={12.5} color={C.quiet}>Dimensions are rounded to the nearest 3″ (1 square = 3″).</T>
        <Named name="Price per square (temporary)"><H gap={11} size={13}><NumberBox name="Price per square" lead="$" width={130} text={desk.price} onInput={(next) => desk.set({ price: next })} /><T color={C.quiet}>/ square</T>{price !== ART.price && <Press style={{ color: C.accent }} onClick={() => desk.set({ price: USUAL_PRICE })}>Reset to {money(ART.price)}</Press>}</H></Named></ToolCard>
      <ToolCard title="Cost Breakdown">{quote ? <><V gap={9}>{row("Dimensions", `${quote.height}″ (${quote.up} sqrs) × ${quote.width}″ (${quote.across} sqrs)`)}{row("Squares", `${quote.up} × ${quote.across} = ${quote.squares} sqrs`)}{row("Weight, rounded up", `${quote.pounds} lb`)}<HRule m={[3, 0]} />
          {row(`${quote.squares} sqrs × ${money(quote.price)}`, money(quote.art))}{quote.shipping > 0 && row(`Shipping (height > ${ART.tall}″)`, `+ ${money(quote.shipping)}`)}{row("Subtotal", money(quote.subtotal))}{row(`Rounded to nearest $${ART.roundTo}`, money(quote.total))}</V>
        <H h={56} pad={[0, 16]} r={12} color={C.good} bg={hex(0x34d399, 0.1)} border={hex(0x34d399, 0.25)}><T size={14} weight={600}>Estimated Total</T><Spacer /><T size={24} weight={700} mono select>{money(quote.total)}</T></H></> : <Quiet>Enter a valid height and width to see the estimate.</Quiet>}</ToolCard></V></H></ToolPage>;
}

// MARK: Setup utility

const ColorBar = ({ colors, counts, numbers }: { colors: number[]; counts?: number[]; numbers?: boolean }) =>
  <div class="tl-bar" style={{ height: numbers ? 54 : 26 }}>{colors.map((color, at) => <span key={at} style={{ flexGrow: counts ? counts[at] : 1, background: hex(color) }}>{numbers && counts?.[at]}</span>)}</div>;
const Detail = ({ name, icon, rows }: { name: string; icon: string; rows: [string, string][] }) =>
  <H gap={12} align="start"><span class="tl-icon"><Icon name={icon} size={14} /></span><V gap={4}><T size={13.5} weight={600}>{name}</T>{rows.map(([label, value], at) => <T key={at} size={13.5} select>{label && <span style={{ color: C.quiet }}>{label}: </span>}{value}</T>)}</V></H>;
export function SetupView() {
  useModel(desk, board, nav);
  const [search, setSearch] = useState(""), input = useRef<HTMLInputElement>(null), { design, size, order } = desk, words = search.trim().toLowerCase();
  useEffect(() => { if (nav.setup && nav.setup !== desk.asked) desk.open(nav.setup); }, [nav.setup]);
  useEffect(() => { void desk.loadBoxes(); }, []);
  const found = words ? board.orders.filter((one) => stageOf(one) !== "Done" && customer(one).toLowerCase().includes(words)).slice(0, MOST_FOUND) : [];
  const name = order && (customer(order) || "Unnamed order"), across = wholeIn(desk.across), up = wholeIn(desk.up), colors = across !== null && up !== null ? spread(design, across, up) : null, look = DESIGNS[design], build = BUILDS[size], boxes = desk.boxes?.[size] ?? [];
  const print = (html: string) => desk.print(printHtml(html)), use = (one: Order) => { desk.use(one); setSearch(""); input.current?.blur(); }, unique = new Set(look?.colors).size;
  return <ToolPage title="Setup Utility"><V gap={16}>
    <H gap={16} align="start"><ToolCard title={design}>{look ? <><img key={look.photo} class="tl-photo" src={`./designs/${look.photo}`} alt={design} /><T size={13.5} color={C.muted}>Number of colors: {look.colors.length}{unique === look.colors.length ? "" : ` · ${unique} unique`}</T><ColorBar colors={look.colors} /></> : <Quiet>This design has no saved colors.</Quiet>}</ToolCard>
      <ToolCard title="Calculator" side={<PrintButton onClick={() => print(calculatorLabel(design, size === CUSTOM ? `${desk.across} x ${desk.up}` : size, colors, name))} />}>
        <Named name="Search orders"><V gap={6}><label class="tl-box"><Icon name="magnifyingglass" size={14} color={C.quiet} /><input ref={input} class="plain-field" aria-label="Search customer names" placeholder="Search customer names…" value={search} onInput={(event) => setSearch(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter" && found[0]) use(found[0]); }} />
            {name && <span class="tl-name"><T lines={1}>{name}</T><Press help="Take this name off the labels" onClick={() => desk.use(null)}><Icon name="xmark" size={11} /></Press></span>}</label>
          {search && <V bg={C.panel} border={C.ring} r={10}>{!found.length && <T size={13} color={C.quiet} style={{ padding: 10 }}>No open orders with that name.</T>}{found.map((one) => <button type="button" key={one.id} class="tl-found" onClick={() => use(one)}><T weight={500} lines={1}>{customer(one)}</T><Spacer min={8} /><T color={C.quiet} lines={1}>{artwork(one)}</T></button>)}</V>}</V></Named>
        <Named name="Choose a size"><Pills>{[...SIZES, CUSTOM].map((one) => <Pick key={one} on={size === one} onClick={() => desk.choose(one)}><SizePill size={one} /></Pick>)}</Pills></Named>
        <Named name="Choose a design"><Pills>{DESIGN_NAMES.map((one) => <Pick key={one} on={design === one} onClick={() => desk.set({ design: one })}><DesignPill name={one} /></Pick>)}</Pills></Named>
        <H gap={13}><Named name="Width in squares"><NumberBox name="Width in squares" text={desk.across} onInput={(next) => desk.measure({ across: next })} /></Named><Named name="Height in squares"><NumberBox name="Height in squares" text={desk.up} onInput={(next) => desk.measure({ up: next })} /></Named></H>
        {colors && look && <><H gap={6} wrap align="baseline"><T size={15} weight={600}>{colors.squares} squares</T><T size={13} color={C.muted}>· {spreadNote(colors)}, spread evenly</T></H><ColorBar colors={look.colors} counts={colors.counts} numbers /></>}</ToolCard></H>
    <H gap={16} align="start"><ToolCard title="Packaging Details" side={build && <PrintButton disabled={!desk.boxes} onClick={() => print(packagingLabel(build, boxes, name))} />}>
        {size === CUSTOM ? <Quiet>Packaging details are not available for custom sizes.</Quiet> : <><Detail name="Box Configuration" icon="shippingbox" rows={[["Quantity", !desk.boxes ? (desk.boxesFailed ? "Couldn’t load" : "Loading…") : boxes.length ? `${boxes.length} box${boxes.length === 1 ? "" : "es"}` : "—"], ...boxes.map((box): [string, string] => [box.label, boxText(box)]), ...(build ? [["Score", build.score], ["Fold", build.fold]] as [string, string][] : [])]} />
          {build ? <><Detail name="Protection" icon="shield" rows={[["", build.wrap]]} /><Detail name="Hardware Kit" icon="hammer" rows={[["", build.hardware], ["Rail", build.rail]]} /></> : <Quiet>Nothing else is entered for this size yet.</Quiet>}</>}</ToolCard>
      <ToolCard title="Backboard Details" side={build && <PrintButton onClick={() => print(backboardLabel(build, name))} />}>
        {build ? <><Detail name="Cutting & Assembly" icon="scissors" rows={[["Panels", counted(build.panels).join(", ")]]} /><Detail name="Backboard Cutting" icon="ruler" rows={counted(build.panels.map(boardFor)).map((one) => ["", one])} /></> : <Quiet>{size === CUSTOM ? "Backboard details are not available for custom sizes." : "Nothing is entered for this size yet."}</Quiet>}</ToolCard></H></V></ToolPage>;
}

// MARK: Quick label

const Preview = ({ pages, wide }: { pages: string[]; wide?: boolean }) => <div class="tl-preview" style={{ height: PREVIEW }} role="img" aria-label="Preview">{pages.length ? pages.map((src, at) => <img key={at} src={src} alt="" />) : <span style={{ aspectRatio: wide ? "3 / 2" : "2 / 3" }}>Preview</span>}</div>;
export function QuickLabelView() {
  useModel(desk);
  const { text, wide, count, picked, saved, uploading } = desk, [shown, setShown] = useState<string[]>([]), [removing, setRemoving] = useState<SavedLabel | null>(null), empty = !text.trim();
  useEffect(() => { void desk.loadSaved(); }, []);
  useEffect(() => {
    let current = true;
    // Waits for a pause in typing.
    const timer = setTimeout(() => void wordSheets(text, wide, count, PREVIEW_PIXELS / LABEL_INCHES).then((pages) => { if (current) setShown(pages); }), shown.length ? SETTLE_MS : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [text, wide, count]);
  const { over, spot } = useDrop({ files: (files) => void desk.upload(files[0]) });
  const clear = (off: boolean, onClick: () => void) => <Press disabled={off} style={{ fontSize: 13.5, fontWeight: 500, color: C.muted }} onClick={onClick}>Clear</Press>;
  return <ToolPage title="Quick Labels"><V gap={16} maxW={WIDTH.quick} style={{ margin: "0 auto" }}><H gap={16} align="start">
      <ToolCard title="Type a label"><textarea class="tl-text" aria-label="Label text" placeholder="Type whatever you want on the label…" value={text} onInput={(event) => desk.set({ text: event.currentTarget.value })} />
        <H gap={13} h={36}><PillSwitch options={[{ value: "tall", name: "Portrait" }, { value: "wide", name: "Landscape" }]} selected={wide ? "wide" : "tall"} pick={(one) => desk.set({ wide: one === "wide" })} /><Spacer />
          <H gap={7} size={13.5} weight={500}><T color={C.muted}>Pages</T><MiniButton icon="minus" label="Remove page" disabled={count <= 1} onClick={() => desk.set({ count: count - 1 })} /><T mono center style={{ minWidth: 12 }}>{count}</T><MiniButton icon="plus" label="Add page" disabled={count >= QUICK.most} onClick={() => desk.set({ count: count + 1 })} /></H></H>
        <Preview pages={shown} wide={wide} /><H gap={11}>{clear(!text, () => desk.set({ text: "" }))}<PrintButton full name={count > 1 ? `Print ${count} Pages` : "Print Label"} disabled={empty} onClick={() => desk.print(printWords(text, wide, count))} /></H></ToolCard>
      <ToolCard title="Print a picture or PDF"><button type="button" class={`tl-drop${over ? " over" : ""}`} disabled={uploading} {...spot} onClick={() => void chooseFiles("image/*,.pdf").then((files) => desk.upload(files[0]))}>
          {uploading ? <><Spinner /><T size={14} weight={500}>Uploading…</T></> : <><Icon name={picked ? "doc" : "square.and.arrow.up"} size={22} color={C.accent} />{picked ? <Middle size={14} weight={500}>{picked.name}</Middle> : <T size={14} weight={500}>Choose a file, or drop one here</T>}<T size={12} color={C.quiet}>{picked ? "Click to choose another" : "PNG, JPG or PDF · saved so other computers can print"}</T></>}</button>
        <div style={{ height: 36 }} /><Preview pages={picked?.file.pages ?? []} /><H gap={11}>{clear(!picked, () => desk.set({ picked: null }))}<PrintButton full disabled={!picked} onClick={() => picked && desk.printFile(picked.file)} /></H></ToolCard></H>
    <H align="start"><ToolCard title="Saved labels" side={<T size={12.5} color={C.quiet}>Available on every computer</T>}>
      {saved ? <>{!saved.length && <Quiet>No labels saved yet.</Quiet>}<V>{saved.map((label) => <H key={label.key} gap={12} pad={[8, 0]} class={`tl-saved${desk.busy.has(label.key) ? " busy" : ""}`}><Icon name={isPdf(label.filename) ? "doc.text" : "photo"} size={14} color={C.quiet} style={{ width: 20 }} />
          <V gap={2} grow><Middle size={14} weight={500}>{label.filename}</Middle>{label.uploadedAt && !Number.isNaN(Date.parse(label.uploadedAt)) && <T size={12} color={C.quiet}>{stamp(label.uploadedAt)}</T>}</V><PrintButton name="Print" onClick={() => void desk.printSaved(label)} /><MiniButton icon="trash" label={`Delete ${label.filename}`} onClick={() => setRemoving(label)} /></H>)}</V></>
        : desk.savedFailed ? <Retry text="Couldn’t load the saved labels." again={() => void desk.loadSaved()} /> : <GhostLines rows={3} />}</ToolCard></H></V>
    {removing && <Confirm title="Delete this saved label?" text={`“${removing.filename}” is removed from every computer.`} action="Delete" danger onYes={() => void desk.remove(removing)} onClose={() => setRemoving(null)} />}</ToolPage>;
}

// MARK: Deleted orders

export function DeletedView() {
  useModel(desk);
  const [older, setOlder] = useState(false), { deleted } = desk, recent = (order: Order) => (deletedOn(order) ?? 0) >= Date.now() - RECENT_MS, fresh = deleted?.filter(recent) ?? [], old = deleted?.filter((one) => !recent(one)) ?? [];
  useEffect(() => { void desk.loadDeleted(); }, []);
  const none = (text: string) => <Glass r={14} pad={[34, 0]} align="center"><T size={14} color={C.quiet}>{text}</T></Glass>, list = (orders: Order[]) => <Glass r={14} style={{ overflow: "hidden" }}>{orders.map((order) => <DeletedRow key={order.id} order={order} busy={desk.restoring.has(order.id)} />)}</Glass>;
  return <ToolPage title="Deleted Orders" side={<PillButton name="Back to orders" icon="arrow.left" onClick={() => nav.open("Orders")} />}><V maxW={WIDTH.deleted} style={{ margin: "0 auto" }}>
    {deleted ? <V gap={16}>{!deleted.length ? none("No deleted orders.") : !fresh.length ? none("No orders deleted in the last 30 days.") : list(fresh)}
        {old.length > 0 && <><button type="button" class="glass tl-older" aria-expanded={older} onClick={() => setOlder(!older)}><T>Older than 30 days ({old.length})</T><Spacer /><Icon name="chevron.down" size={13} style={{ transform: older ? "rotate(180deg)" : "none" }} /></button>{older && list(old)}</>}</V>
      : desk.deletedFailed ? <Retry text="Couldn’t load deleted orders." again={() => void desk.loadDeleted()} /> : <V gap={9} class="shimmer">{Array.from({ length: 6 }, (_, at) => <Ghost key={at} h={58} r={12} />)}</V>}</V></ToolPage>;
}
function DeletedRow({ order, busy }: { order: Order; busy: boolean }) {
  const due = dueLabel(order), at = deletedOn(order);
  return <H gap={12} pad={[10, 16]} class="tl-saved"><V gap={3} grow><T size={14} weight={500} lines={1}>{customer(order) || "Unnamed order"}</T><T size={12.5} color={C.muted} lines={1}>{[order.design, order.size, due && `Due ${due}`].filter(Boolean).join(" · ")}</T><T size={12} color={C.quiet} lines={1}>{[order.status, at && stamp(at)].filter(Boolean).join(" · ")}</T></V>
    <PillButton name={busy ? "Restoring…" : "Restore"} icon="arrow.counterclockwise" disabled={busy} onClick={() => void desk.restore(order)} /></H>;
}
