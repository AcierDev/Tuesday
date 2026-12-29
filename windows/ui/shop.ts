// How the shop builds, packs and prices each design and size. The same rules as the website and the Mac app.
import { panel } from "./orders.ts";

export type Design = { photo: string; colors: number[] };
export type Build = { panels: string[]; score: string; fold: string; wrap: string; hardware: string; rail: string };
export const DESIGNS: Record<string, Design> = {
  "Coastal Dream": { photo: "coastal.webp", colors: [0xB0744A, 0xC18F6A, 0xD1AA8A, 0xBEAF99, 0xA9B4A5, 0x92A099, 0x849290, 0x6E7F83, 0x77919D, 0x7C9DAD, 0x567E8B, 0x3E6974, 0x194A51, 0x1C424E, 0x21394B] },
  "Striped Coastal Dream": { photo: "striped-coastal.webp", colors: [0xB0744A, 0xC18F6A, 0xD1AA8A, 0xBEAF99, 0xA9B4A5, 0x92A099, 0x849290, 0x6E7F83, 0x77919D, 0x7C9DAD, 0x567E8B, 0x3E6974, 0x194A51, 0x1C424E, 0x21394B] },
  "Tidal": { photo: "tidal.webp", colors: [0xC6CACA, 0xA0A5A7, 0x7F8486, 0x6E7F83, 0x77919D, 0x7C9DAD, 0x567E8B, 0x3E6974, 0x194A51, 0x1C424E, 0x21394B] },
  "Oceanic Harmony": { photo: "ft5.webp", colors: [0x21394B, 0x1C424E, 0x194A51, 0x3E6974, 0x567E8B, 0x7C9DAD, 0x77919D, 0x6E7F83, 0x849290, 0x92A099, 0xA9B4A5, 0x92A099, 0x849290, 0x6E7F83, 0x77919D, 0x7C9DAD, 0x567E8B, 0x3E6974, 0x194A51, 0x1C424E, 0x21394B] },
  "Striped Oceanic Harmony": { photo: "striped-ft5.webp", colors: [0x21394B, 0x1C424E, 0x194A51, 0x3E6974, 0x567E8B, 0x7C9DAD, 0x77919D, 0x6E7F83, 0x849290, 0x92A099, 0xA9B4A5, 0x92A099, 0x849290, 0x6E7F83, 0x77919D, 0x7C9DAD, 0x567E8B, 0x3E6974, 0x194A51, 0x1C424E, 0x21394B] },
  "Timberline": { photo: "timberline.webp", colors: [0x4F3426, 0x715243, 0x967A6A, 0xA58C7B, 0xBBA595, 0xCBB9AB, 0xD9CDC3, 0xCBB9AB, 0xBBA595, 0xA58C7B, 0x967A6A, 0x715243, 0x4F3426] },
  "Striped Timberline": { photo: "striped-timberline.webp", colors: [0x4F3426, 0x715243, 0x967A6A, 0xA58C7B, 0xBBA595, 0xCBB9AB, 0xD9CDC3, 0xCBB9AB, 0xBBA595, 0xA58C7B, 0x967A6A, 0x715243, 0x4F3426] },
  "Amber": { photo: "amber.webp", colors: [0x4F3426, 0x714531, 0x824E37, 0x92573D, 0xB46848, 0xAD7C68, 0xAA8778, 0xA79187, 0xA0A5A7, 0xC0C3C4, 0xD0D2D3, 0xDFE1E2, 0xFFFFFF] },
  "Sapphire": { photo: "sapphire.webp", colors: [0xD9ED92, 0x99D98C, 0x76C893, 0x52B69A, 0x34A0A4, 0x168AAD, 0x1A759F, 0x1E6091, 0x184E77] },
  "Winter": { photo: "winter.webp", colors: [0x015D87, 0x017CA7, 0x289EC4, 0x89C6DF, 0xB7DFE8, 0x89C6DF, 0x289EC4, 0x017CA7, 0x015D87] },
  "Forest": { photo: "forest.webp", colors: [0xFFFFFF, 0xE3E5E5, 0xC6CACA, 0xB3B8B9, 0xA0A5A7, 0xA5ADA6, 0xA9B4A5, 0x7B8476, 0x4D5346, 0x414035, 0x342D24, 0x281A13, 0x1A110D, 0x000000] },
  "Autumn": { photo: "autumn.webp", colors: [0xA82E33, 0xC33A36, 0xE16F3E, 0xEC8430, 0xF4A045, 0xEC8430, 0xE16F3E, 0xC33A36, 0xA82E33] },
  "Elemental": { photo: "elemental.webp", colors: [0x44484D, 0x63686D, 0x72777C, 0xA0A5A7, 0xB5B3A8, 0xCCC1AA, 0xE4CEAC, 0xDCBD92, 0xD2B084, 0xC19763] },
  "Abyss": { photo: "abyss.webp", colors: [0x22394A, 0x3D5F72, 0x4B7083, 0x5B8092, 0x7C9DAD, 0x9FB3B7, 0xB1BEBB, 0xC5C9C0, 0xEEE0CA, 0xEFE5D3, 0xEEE0CA, 0xC5C9C0, 0xB1BEBB, 0x9FB3B7, 0x7C9DAD, 0x5B8092, 0x4B7083, 0x3D5F72, 0x22394A] },
  "Spectrum": { photo: "spectrum.webp", colors: [0x01717E, 0x08808E, 0x4DA6B2, 0x7DC1CB, 0xA6D0D6, 0xBEC1C3, 0xD4D8D7, 0xBEC1C3, 0xBDB4D4, 0xAFA5C7, 0x968DB8, 0x716998, 0x4D426E] },
  "Aloe": { photo: "aloe.webp", colors: [0xC6D5C9, 0xAAC2B3, 0x91AF9D, 0x7D9B89, 0x61826C, 0x4F6A56, 0x3D5541] },
  "Mirage": { photo: "mirage.webp", colors: [0x708D9E, 0x8095A0, 0x80969D, 0x90A0A6, 0xA6A69B, 0xB1A290, 0xB3A491, 0xA79582, 0xA18D7D] },
  "Amethyst": { photo: "amethyst.webp", colors: [0xB0D9E8, 0x80BFD7, 0x419AB7, 0x006985, 0x6289C6, 0x365496, 0x4E4E8C, 0x413D6D] },
  "Brisket": { photo: "brisket.webp", colors: [0xF5E0BE, 0xE7BF95, 0xD99D6B, 0xCE8C68, 0xC37A65, 0xA46D67, 0x855F69, 0x76636F, 0x666775, 0x525E6D, 0x304758, 0x21394B] },
  "Nevada": { photo: "nevada.webp", colors: [0xF6EEDD, 0xEDD3B1, 0xE2A573, 0xD4743B, 0xBA5D32, 0x8D4628, 0x723B24, 0x573020, 0x41281B, 0x2B1F16] },
  "Mint": { photo: "mint.webp", colors: [0x0C6170, 0x1D9497, 0x37BEB0, 0x5ACDC4, 0x81D9D4, 0xACE6E2, 0xDBF5F0, 0xACE6E2, 0x81D9D4, 0x5ACDC4, 0x37BEB0, 0x1D9497, 0x0C6170] },
};
/** 32 x 16 and 40 x 16 aren't entered on the website either. */
export const BUILDS: Record<string, Build> = {
  "14 x 7": { panels: ["14 x 7"], score: "10, 13.5 (level)", fold: "22, 4, 44.4", wrap: "4w big (tall) bubble + (2x) 4w foam", hardware: "10 Black screws, 2 Anchors + 2 Bolts", rail: "15" },
  "16 x 6": { panels: ["16 x 6"], score: "10, 13.5 (level)", fold: "16, 4, 56.4", wrap: "5w big (tall) bubble + (2x) 5w foam", hardware: "10 Black screws, 2 Anchors + 2 Bolts", rail: "16" },
  "16 x 10": { panels: ["8x10", "8x10"], score: "5.5", fold: "30, 6, 30-1.6", wrap: "6w small (tall) bubble + (2x) 6w foam", hardware: "10 Black screws, 2 Anchors + 2 Bolts", rail: "42" },
  "20 x 10": { panels: ["10x10", "10x10"], score: "5.5", fold: "34, 6, 34-1.6", wrap: "6w small (tall) bubble + (2x) 6w foam", hardware: "15 Black screws, 3 Anchors + 3 Bolts", rail: "48" },
  "24 x 10": { panels: ["12x10", "12x10"], score: "5.5", fold: "40, 6, 40-1.6", wrap: "6w small (tall) bubble + (2x) 6w foam", hardware: "15 Black screws, 3 Anchors + 3 Bolts", rail: "48" },
  "20 x 12": { panels: ["10x12", "10x12"], score: "5.5", fold: "40, 6, 40-1.6", wrap: "6w small (tall) bubble + (2x) 6w foam", hardware: "15 Black screws, 3 Anchors + 3 Bolts", rail: "48" },
  "24 x 12": { panels: ["10x12", "7x12", "7x12"], score: "3.5", fold: "35, 4, 35-1.4", wrap: "6w big (tall) bubble + (2x) 6w foam", hardware: "15 Black screws, 4 Anchors + 4 Bolts", rail: "52" },
  "28 x 12": { panels: ["7x12", "7x12", "7x12", "7x12"], score: "5.75, 11.5", fold: "21, 6, 42.6", wrap: "6w small (tall) bubble + (2x) 6w foam (sideways)", hardware: "20 Black screws, 7 Anchors + 7 Bolts", rail: "48 + 30" },
  "28 x 16": { panels: ["7x16", "7x16", "7x16", "7x16"], score: "5.75, 11.5", fold: "15,6,54,6", wrap: "6w small (tall) bubble + (1x) 6w foam", hardware: "20 Black screws, 7 Anchors + 7 Bolts", rail: "48 + 30" },
  "36 x 16": { panels: ["7x16", "7x16", "7x16", "7x16", "8x16"], score: "5.75, 11.5", fold: "15,6,54,6", wrap: "6w small (tall) bubble + (1x) 6w foam", hardware: "20 Black screws, 7 Anchors + 7 Bolts", rail: "(2x) 48" },
};

/** The website's custom art price rules. */
export const ART = { square: 3, price: 4.2, roundTo: 5, gramsPerSquare: 96, gramsPerPound: 453.592,
  /** Art taller than this costs more to ship, one charge for each further step. */
  tall: 65, tallStep: 16, tallCharge: 100,
  /** Shepit sizes are in inches. The others count 3-inch squares. */
  shepit: ['10" x 18"', '18" x 24"', '24" x 36"'] } as const;
/** The width and height in inches of a size's pill. */
export function inches(size: string) {
  const unit = size.includes('"') ? 1 : ART.square, found = panel(size.replaceAll('"', ""));
  return found && { width: found.width * unit, height: found.height * unit };
}
const PLAIN = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 2 }), MONEY = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (amount: number) => MONEY.format(amount);
export const numberIn = (text: string) => { const value = text.trim() ? Number(text) : NaN; return Number.isFinite(value) ? value : null; };
/** A whole number, or null. */
export const wholeIn = (text: string) => (/^\s*[+-]?\d+\s*$/.test(text) ? Number(text) : null);
export type Quote = { height: number; width: number; up: number; across: number; squares: number; pounds: number; price: number; art: number; shipping: number; subtotal: number; total: number };
const LONGEST = 10_000, FOOT = 12;
/** Null until both sides are real sizes. */
export function artQuote(high: string, wide: string, feet = false, price: number = ART.price): Quote | null {
  const h = numberIn(high), w = numberIn(wide);
  if (h === null || w === null || h <= 0 || w <= 0 || h >= LONGEST || w >= LONGEST) return null;
  const rounded = (side: number) => Math.round(side * (feet ? FOOT : 1) / ART.square) * ART.square, height = rounded(h), width = rounded(w), up = height / ART.square, across = width / ART.square, squares = up * across;
  if (!squares) return null;
  const art = squares * price, shipping = height > ART.tall ? Math.ceil((height - ART.tall) / ART.tallStep) * ART.tallCharge : 0, subtotal = art + shipping;
  return { height, width, up, across, squares, pounds: Math.ceil(squares * ART.gramsPerSquare / ART.gramsPerPound), price, art, shipping, subtotal, total: Math.round(subtotal / ART.roundTo) * ART.roundTo };
}
/** Such as 21" x 3.5 Feet. */
export function artLabel(size: string) { const side = inches(size); return side ? `${Math.min(side.width, side.height)}" x ${PLAIN.format(Math.max(side.width, side.height) / FOOT)} Feet` : size; }
/** The number in a box, changed to the other unit. */
export const convert = (text: string, toFeet: boolean) => { const value = numberIn(text); return value === null ? text : toFeet ? (value / FOOT).toFixed(2) : (value * FOOT).toFixed(0); };

export type Box = { label: string; length: number; width: number; height: number; weight: number };
export const boxText = (box: Box) => `${PLAIN.format(box.length)}" × ${PLAIN.format(box.width)}" × ${PLAIN.format(box.height)}" · ${PLAIN.format(box.weight)}lb`;
export type Spread = { counts: number[]; squares: number; moved: number; added: boolean };
export const spreadNote = ({ moved, added }: Spread) => `${moved} square${moved === 1 ? "" : "s"} ${added ? "added to" : "subtracted from"} colors`;
/** Oceanic Harmony fades to one center color, which gets twice the share of the others. */
const DOUBLED = ["Oceanic Harmony", "Striped Oceanic Harmony"], DOUBLED_WEIGHT = 2;
/** More than any real piece, so a typing slip can't stall the page. */
const MOST_SQUARES = 1_000_000;
/** How many squares to paint in each color. */
export function spread(design: string, width: number, height: number): Spread | null {
  const colors = DESIGNS[design]?.colors.length, squares = width * height;
  if (!colors || width <= 0 || height <= 0 || squares > MOST_SQUARES) return null;
  if (DOUBLED.includes(design)) {
    const weights = Array.from({ length: colors }, (_, at) => (at === Math.floor(colors / 2) ? DOUBLED_WEIGHT : 1)), all = weights.reduce((sum, one) => sum + one, 0), counts = weights.map((one) => Math.floor(squares * one / all));
    const moved = squares - counts.reduce((sum, one) => sum + one, 0), order = weights.map((_, at) => at).sort((a, b) => squares * weights[b] % all - squares * weights[a] % all || a - b);
    for (const at of order.slice(0, moved)) counts[at]++;
    return { counts, squares, moved, added: true };
  }
  const low = Math.floor(squares / colors), high = low + (squares % colors ? 1 : 0), extra = squares - low * colors, short = high * colors - squares, added = extra <= short, moved = added ? extra : short;
  const counts = Array<number>(colors).fill(added ? low : high);
  for (let step = 0; step < moved; step++) counts[Math.floor(step * colors / moved)] += added ? 1 : -1;
  return { counts, squares, moved, added };
}
/** The same things counted together, such as 7x12 (×4). */
export const counted = (items: string[]) => [...new Set(items)].map((item) => { const count = items.filter((one) => one === item).length; return count > 1 ? `${item} (×${count})` : item; });
/** The board to cut for a panel: 3 inches a square, less 3/16 so the pieces fit. */
export function boardFor(name: string) { const size = panel(name), cut = (squares: number) => `${squares * ART.square - 1} 13/16"`; return size ? `${name} panel → ${cut(size.width)} x ${cut(size.height)}` : name; }

// The three 4×6 labels.
const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const part = (title: string, body: string) => `<div class='section'><h3>${title}</h3>${body}</div>`, pair = (name: string, value: string) => `<div><span class='l'>${name}:</span> ${escaped(value)}</div>`;
const labelPage = (title: string, customer: string | null, parts: string[]) => `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${title}</title><style>
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; } html, body { margin: 0; }
body { width: 4in; height: 5.99in; padding: 0.25in; border: 1px solid #000; overflow: hidden; font: 400 14px/1.6 system-ui, sans-serif; color: #2d3748; }
.customer { font-size: 16px; font-weight: 500; color: #1a202c; margin-bottom: 8px; text-decoration: underline; }
h2 { font-size: 18px; font-weight: 500; margin: 0 0 16px; padding-bottom: 8px; border-bottom: 2px solid #e2e8f0; color: #1a202c; line-height: 1.3; }
h3 { font-size: 16px; font-weight: 500; color: #000; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 0.5px; line-height: 1.3; }
.section { padding-bottom: 12px; margin-bottom: 12px; border-bottom: 1px solid #e2e8f0; } .section:last-of-type { border: 0; margin: 0; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; } .l { color: #718096; }
.bar { display: flex; height: 40px; margin-top: 4px; } .bar div { display: flex; align-items: center; justify-content: center; font-size: 11px; color: #000; border: 1px solid #000; min-width: 0; }
.line { border-bottom: 1px solid #000; width: 200px; margin-top: 30px; } .by { font-size: 12px; color: #666; }
</style></head><body>${customer === null ? "" : `<div class='customer'>Customer: ${escaped(customer)}</div>`}<h2>${title}</h2>${parts.join("")}<div class="line"></div><div class="by">Verified By</div></body></html>`;
export const calculatorLabel = (design: string, size: string, colors: Spread | null, customer: string | null) => labelPage("Calculator Details", customer, [part("Dimensions", `<div class='grid'>${pair("Size", size)}${pair("Design", design)}</div>`),
  ...(colors ? [part("Color Distribution", `${pair("Total Squares", String(colors.squares))}${pair("Adjustment", spreadNote(colors))}<div class='l'>Distribution:</div><div class='bar'>${colors.counts.map((one) => `<div style='width:${one / Math.max(colors.squares, 1) * 100}%'>${one}</div>`).join("")}</div>`)] : [])]);
export const packagingLabel = (build: Build, boxes: Box[], customer: string | null) => labelPage("Packaging Details", customer, [
  part("Box Configuration", `<div class='grid'>${pair("Quantity", String(boxes.length))}${pair("Score", build.score)}${pair("Fold", build.fold)}</div>${boxes.map((box) => `<div>${escaped(box.label)}: ${escaped(boxText(box))}</div>`).join("")}`),
  part("Protection", escaped(build.wrap)), part("Hardware Kit", `<div>${escaped(build.hardware)}</div>${pair("Rail", build.rail)}`)]);
export const backboardLabel = (build: Build, customer: string | null) => labelPage("Backboard Details", customer, [part("Cutting &amp; Assembly", pair("Panels", counted(build.panels).join(", "))),
  part("Backboard Cutting", counted(build.panels.map(boardFor)).map((one) => `<div>${escaped(one)}</div>`).join(""))]);

/** Words on one or more 4×6 labels, as large as they fit. Sizes are in points. */
export const QUICK = { margin: 18, spacing: 1.1, smallest: 4.5, largest: 750, step: 0.4, readable: 24, most: 4 };
/** `measure` gives the width of some text at size 1. Answers with the size and each page's lines. */
export function quickLayout(text: string, room: { width: number; height: number }, pages: number, measure: (text: string) => number) {
  const paragraphs = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n").map((line) => line.split(/\s+/).filter(Boolean)), longest = Math.max(0, ...paragraphs.flat().map(measure));
  const lines = (size: number) => paragraphs.flatMap((words) => {
    const made: string[] = [], wide = (some: string) => measure(some) * size > room.width;
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (!wide(next)) { line = next; continue; }
      if (line) made.push(line);
      line = word;
      // A word too long for a line of its own carries on below.
      while (line.length > 1 && wide(line)) { const letters = [...line]; let count = letters.length; while (count > 1 && wide(letters.slice(0, count).join(""))) count--; if (count === letters.length) break; made.push(letters.slice(0, count).join("")); line = letters.slice(count).join(""); }
    }
    return [...made, line];
  });
  const perPage = (size: number) => Math.floor(room.height / (size * QUICK.spacing) + 1e-6);
  // Words stay whole, unless that would make the print too small to read.
  const fits = (size: number) => !(size > QUICK.readable && longest * size > room.width) && lines(size).length <= perPage(size) * pages;
  let low = QUICK.smallest, high = QUICK.largest;
  while (high - low > QUICK.step) { const middle = (low + high) / 2; if (fits(middle)) low = middle; else high = middle; }
  const all = lines(low), each = perPage(low);
  return { size: low, pages: Array.from({ length: pages }, (_, at) => all.slice(at * each, (at + 1) * each)) };
}
