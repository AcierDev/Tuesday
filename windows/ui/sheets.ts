// Pictures of 4×6 labels, for the preview and the printer alike.
import { dataUrl, drawPage, openPdf, PAPER, printHtml, type Pdf } from "./print.ts";
import { QUICK, quickLayout } from "./shop.ts";

const POINTS = 72, DPI = 600, MOST_PREVIEWS = 4;
/** Small pictures print at 96 dots an inch, as on the website. */
const PICTURE_SCALE = 0.75, FONT = (size: number) => `700 ${size}px Geist, "Segoe UI", sans-serif`, MEASURE_AT = 100;
export const PREVIEW_PIXELS = 900;
function blank(paper: { width: number; height: number }, dpi = DPI) {
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d")!;
  canvas.width = paper.width / POINTS * dpi; canvas.height = paper.height / POINTS * dpi;
  pen.scale(dpi / POINTS, dpi / POINTS); pen.fillStyle = "#fff"; pen.fillRect(0, 0, paper.width, paper.height); pen.fillStyle = "#000";
  return { canvas, pen };
}
/** Typed words as pictures, one for each label. */
export async function wordSheets(text: string, wide: boolean, count: number, dpi = DPI): Promise<string[]> {
  if (!text.trim()) return [];
  await document.fonts.load(FONT(MEASURE_AT), text);
  const paper = wide ? { width: PAPER.label.height, height: PAPER.label.width } : PAPER.label, room = { width: paper.width - 2 * QUICK.margin, height: paper.height - 2 * QUICK.margin };
  const ruler = blank(PAPER.label, 1).pen; ruler.font = FONT(MEASURE_AT);
  const { size, pages } = quickLayout(text, room, count, (some) => ruler.measureText(some).width / MEASURE_AT), line = size * QUICK.spacing;
  return pages.map((lines) => {
    const { canvas, pen } = blank(paper, dpi); pen.font = FONT(size); pen.textAlign = "center";
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText("x");
    // One label is centered. Several fill from the top.
    const top = QUICK.margin + (count === 1 ? Math.max(0, (room.height - lines.length * line) / 2) : 0);
    lines.forEach((words, at) => pen.fillText(words, paper.width / 2, top + at * line + (line + up - down) / 2));
    return canvas.toDataURL("image/png");
  });
}
/** Every label in one job. A page's last sliver is left off, so none spills onto an empty label. */
export async function printWords(text: string, wide: boolean, count: number) {
  const { width, height } = PAPER.label, turn = wide ? `width:${height}pt;height:${width}pt;transform:translate(-50%,-50%) rotate(90deg)` : `width:${width}pt;height:${height}pt;transform:translate(-50%,-50%)`;
  await printHtml(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0}div{position:relative;width:${width}pt;height:${height - 0.5}pt;overflow:hidden;break-after:page}div:last-child{break-after:auto}img{position:absolute;left:50%;top:50%;${turn}}</style></head><body>${(await wordSheets(text, wide, count)).map((src) => `<div><img src="${src}"></div>`).join("")}</body></html>`);
}
export type LabelFile = { pages: string[]; pdf?: Pdf };
/** A saved picture or PDF, ready to show and print. Null when it can't be read. */
export async function labelFile(bytes: Uint8Array<ArrayBuffer>, isPdf: boolean, type = ""): Promise<LabelFile | null> {
  if (isPdf) {
    const pdf = await openPdf(bytes);
    if (!pdf) return null;
    try { const pages: string[] = []; for (let at = 1; at <= Math.min(pdf.numPages, MOST_PREVIEWS); at++) pages.push((await drawPage(pdf, at, PREVIEW_PIXELS)).toDataURL("image/png")); return { pages, pdf }; } catch { return null; }
  }
  try {
    const image = new Image(); image.src = await dataUrl(bytes, type || "image/png"); await image.decode();
    const { canvas, pen } = blank(PAPER.label), scale = Math.min(PAPER.label.width / image.naturalWidth, PAPER.label.height / image.naturalHeight, PICTURE_SCALE), width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    pen.drawImage(image, (PAPER.label.width - width) / 2, (PAPER.label.height - height) / 2, width, height);
    return { pages: [canvas.toDataURL("image/png")] };
  } catch { return null; }
}
