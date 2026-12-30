// The shop's ready-made labels and the Boxes Due sheet (PrintView.swift).
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { askDesk } from "./ask.ts";
import { board } from "./board.ts";
import { days } from "./days.ts";
import { C, Ghost, Glass, H, PageTitle, PillButton, Press, Symbol as Icon, T, Tiny, useKey, V } from "./kit.tsx";
import { Model, useModel } from "./model.ts";
import { allowed } from "./nav.ts";
import { boxesDue } from "./orders.ts";
import { drawPage, openPdf, PAPER, printHtml, printShopPdf, printShopPicture, type Pdf } from "./print.ts";
import { PrintButton } from "./tools-view.tsx";

// The website's own files, packed into the app, so they print without a connection.
const PDFS = import.meta.glob<string>("../../public/pdf/*.pdf", { query: "?inline", import: "default" }), PICTURES = import.meta.glob<string>("../../public/images/*.{png,jpg}", { query: "?inline", import: "default" });
const SHARP = 700, PREVIEW_WIDTH = 340, ASK_ROOM = 76, WEEKS = [1, 2, 3];
type Item = { id: string; name: string; title: string; picture?: boolean };
const picture = (file: string, name: string): Item => ({ id: `../../public/images/${file}`, name, title: name, picture: true });
const pdf = (file: string, name: string): Item => ({ id: `../../public/pdf/${file}.pdf`, name, title: file.startsWith("vertical") ? `${name} (Vertical)` : name });
const LABELS = [picture("drywall-anchors.png", "Drywall Anchors"), picture("hanging-examples.png", "Hanging Examples"), picture("fragile-stickers.jpg", "Fragile Stickers")];
const STANDARD = ["2 Boxes", "2 Panels", "3 Boxes", "3 Panels", "4 Boxes", "4 Panels", "5 Panels"].map((name) => pdf(name.toLowerCase().replace(" ", "-"), name));
const VERTICAL = ["2-panels", "3-panels", "4-panels", "5-panes"].map((file) => pdf(`vertical-${file}`, `${file[0]} Panels`));
/** What the website's quick print menu offers. */
const QUICK = [{ name: "Boxes", tint: "#60a5fa", items: ["2 Boxes", "3 Boxes", "4 Boxes"] }, { name: "Panels", tint: "#34d399", items: ["3 Panels", "4 Panels", "5 Panels"] }].map((group) => ({ ...group, items: group.items.map((name) => STANDARD.find((one) => one.name === name)!) })), QUICK_PICTURE = LABELS[0], DUE_TINT = "#fbbf24", QUICK_WIDTH = 420;
const ALL = [...LABELS, ...STANDARD, ...VERTICAL];

class PrintDesk extends Model {
  ready = new Map<string, { pages: string[]; file?: Pdf }>();
  failed = false;
  problem = "";
  private loading = false;
  /** Loads once and keeps them, so printing is instant. */
  async load() {
    if (this.loading || this.ready.size === ALL.length || !allowed("Print")) return;
    this.loading = true;
    let missed = false;
    for (const item of ALL) {
      if (this.ready.has(item.id)) continue;
      try {
        const src = await (item.picture ? PICTURES : PDFS)[item.id]();
        if (item.picture) this.ready.set(item.id, { pages: [src] });
        else {
          const file = await openPdf(Uint8Array.from(atob(src.slice(src.indexOf(",") + 1)), (letter) => letter.charCodeAt(0)));
          if (!file) throw new Error("Not a PDF");
          const pages: string[] = [];
          for (let at = 1; at <= file.numPages; at++) pages.push((await drawPage(file, at, SHARP)).toDataURL("image/png"));
          this.ready.set(item.id, { pages, file });
        }
      } catch { missed = true; }
      this.changed();
    }
    this.failed = missed; this.loading = false; this.changed();
  }
  print(item: Item) { const found = this.ready.get(item.id); if (found) this.run(found.file ? printShopPdf(found.file) : printShopPicture(found.pages[0])); }
  /** How many boxes of each size the orders due in the next weeks need, on one letter page. */
  printBoxesDue(weeks: number) { this.run(printHtml(boxesPage(weeks, boxesDue(board.orders, weeks)), PAPER.letter, BOXES.margin)); }
  private run(work: Promise<void>) { this.problem = ""; work.catch(() => { this.problem = "Couldn’t print. Check the printer and try again."; this.changed(); }); this.changed(); }
}
const desk = new PrintDesk();

/** The website's Boxes Due sheet. Rows shrink as there are more of them, so it stays one page. */
const BOXES = { margin: 43.2, rowArea: 600, largest: 40, smallest: 16, rowHeight: 1.8, count: 1.1, pad: 0.4 };
function boxesPage(weeks: number, rows: { size: string; boxes: number }[], today = days.today()) {
  const font = Math.max(BOXES.smallest, Math.min(BOXES.largest, Math.floor(BOXES.rowArea / Math.max(rows.length, 1) / BOXES.rowHeight))), count = Math.round(font * BOXES.count), pad = Math.round(font * BOXES.pad);
  const body = rows.length ? rows.map((row) => `<tr><td class='size'>${row.size}</td><td class='qty'>${row.boxes}</td></tr>`).join("") : "<tr><td class='empty' colspan='2'>Nothing due in this window</td></tr>";
  const total = rows.length ? `<tfoot><tr><td>Total Boxes</td><td class='qty'>${rows.reduce((sum, row) => sum + row.boxes, 0)}</td></tr></tfoot>` : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Boxes Due</title><style>
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; font-family: "Segoe UI", Helvetica, Arial, sans-serif; color: #000; font-size: 18px; line-height: 1.3; }
.header { border-bottom: 4px solid #000; padding-bottom: 14px; }
.header-top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
.brand { font-size: 18px; letter-spacing: 0.22em; text-transform: uppercase; font-weight: 800; margin: 0; }
.window { font-size: 20px; font-weight: 700; text-align: right; }
.title { font-size: 46px; font-weight: 800; margin: 8px 0 0; }
.meta { font-size: 18px; font-weight: 600; margin: 12px 0 0; }
table { width: 100%; border-collapse: collapse; margin-top: 12px; }
th { text-align: left; font-size: 20px; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 800; padding: 10px; border-bottom: 3px solid #000; }
th.qty, td.qty { text-align: right; }
tbody td { padding: ${pad}px 10px; border-bottom: 2px solid #999; vertical-align: baseline; }
td.size { font-size: ${font}px; font-weight: 800; white-space: nowrap; }
td.qty { font-size: ${count}px; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; width: 1%; }
td.empty { text-align: center; font-size: 28px; padding: 40px 0; }
tfoot td { border-top: 4px solid #000; padding: 18px 10px 0; font-size: 26px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; }
tfoot td.qty { font-size: ${count}px; }
</style></head><body><div class="header"><div class="header-top"><p class="brand">Everwood</p><div class="window">Next ${weeks} Week${weeks === 1 ? "" : "s"} · through ${days.label(days.shift(today, weeks * 7), { month: "long", day: "numeric" })}</div></div>
<h1 class="title">Boxes Due</h1></div><p class="meta">Generated ${days.label(today, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</p>
<table><thead><tr><th>Size</th><th class="qty">Boxes</th></tr></thead><tbody>${body}</tbody>${total}</table></body></html>`;
}
const plural = (weeks: number) => `${weeks} week${weeks === 1 ? "" : "s"}`;

/** The quick prints that open from the Print button on the left strip. */
export function QuickPrints({ onClose }: { onClose: () => void }) {
  useModel(desk, board);
  useEffect(() => { void desk.load(); }, []);
  const tile = (name: string, disabled: boolean, print: () => void) => { const [count, word] = name.split(" "); return <button type="button" key={name} class="qp-tile" aria-label={`Print ${name}`} disabled={disabled} onClick={() => { onClose(); print(); }}><b>{count}</b>{word.toLowerCase()}</button>; };
  const group = (name: string, tint: string, tiles: ComponentChildren) => <section key={name} class="qp-group" style={{ "--tint": tint }}><h3>{name}</h3><div>{tiles}</div></section>;
  return <div class="qp" style={{ width: QUICK_WIDTH }}><h2><Icon name="printer" size={20} />Print</h2>
    {QUICK.map((one) => group(one.name, one.tint, one.items.map((item) => tile(item.name, !desk.ready.has(item.id), () => desk.print(item)))))}
    {allowed("Orders") && group("Boxes due in the next", DUE_TINT, WEEKS.map((weeks) => tile(plural(weeks), !board.orders.length, () => desk.printBoxesDue(weeks))))}
    <button type="button" class="qp-wide" disabled={!desk.ready.has(QUICK_PICTURE.id)} onClick={() => { onClose(); desk.print(QUICK_PICTURE); }}><Icon name="screwdriver" size={20} />{QUICK_PICTURE.name}</button></div>;
}

export function PrintView() {
  useModel(desk);
  const [picked, setPicked] = useState(LABELS[0]), shown = desk.ready.get(picked.id);
  useEffect(() => { void desk.load(); }, []);
  useKey(shown ? "ctrl+p" : "", () => desk.print(picked));
  const group = (name: string, items: Item[]) => <V gap={10}><Tiny>{name}</Tiny><div class="pr-grid">{items.map((item) => { const first = desk.ready.get(item.id)?.pages[0]; return <button type="button" key={item.id} class={`pr-item${item === picked ? " on" : ""}`} aria-pressed={item === picked} onClick={() => setPicked(item)}><span>{first ? <img src={first} alt="" /> : <span class="shimmer grow"><Ghost h={92} /></span>}</span><T size={13} weight={500} lines={1}>{item.name}</T></button>; })}</div></V>;
  return <V grow><H h={58} pad={[0, 20]} bg={C.header} class="tl-head"><PageTitle>Label Printing</PageTitle></H>
    <H grow gap={16} align="stretch" pad={[16, 16, 16 + (askDesk.allowed ? ASK_ROOM : 0), 16]} minH={0}><Glass r={16} grow scroll class="quiet-scroll" gap={20} pad={18}>
        {group("Labels", LABELS)}{group("Boxes and panels", STANDARD)}{group("Vertical panels", VERTICAL)}
        {allowed("Orders") && <V gap={10}><Tiny>Boxes due</Tiny><H gap={9} wrap>{WEEKS.map((weeks) => <PillButton key={weeks} name={`Next ${plural(weeks)}`} icon="printer" onClick={() => desk.printBoxesDue(weeks)} />)}</H></V>}
        {desk.failed && <H gap={8} size={13} color={C.amber}><T>Some labels couldn’t load.</T><Press class="tl-line" onClick={() => void desk.load()}>Try again</Press></H>}</Glass>
      <Glass r={16} gap={13} pad={18} w={PREVIEW_WIDTH} align="center" style={{ flex: "none" }}><T size={16} weight={600}>{picked.title}</T><div class="pr-pages">{shown ? shown.pages.map((src, at) => <img key={at} src={src} alt={`Page ${at + 1}`} />) : <span class="shimmer" style={{ width: "100%" }}><Ghost h={300} r={10} /></span>}</div>
        {desk.problem && <T size={13} color={C.amber}>{desk.problem}</T>}<PrintButton full name="Print" disabled={!shown} onClick={() => desk.print(picked)} /></Glass></H></V>;
}
