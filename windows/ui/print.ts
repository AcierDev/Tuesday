// PDFs on screen and on paper. Each printed page is drawn at printer sharpness and handed to Windows as one sheet.
import * as pdf from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { printPage } from "./native.ts";
import { ownPaper, type Sheet } from "./paper.ts";

pdf.GlobalWorkerOptions.workerSrc = worker;
const POINTS = 72, PRINT_DPI = 600, MOST_PIXELS = 34_000_000;
/** Paper sizes in points, 72 to an inch. */
export const PAPER = { label: { width: 288, height: 432 }, letter: { width: 612, height: 792 } } as const;
export type Pdf = pdf.PDFDocumentProxy;
/** Null when it isn't a PDF this can read. */
export async function openPdf(bytes: Uint8Array): Promise<Pdf | null> { try { return await pdf.getDocument({ data: bytes.slice() }).promise; } catch { return null; } }

/** Draws one page, as wide as asked in pixels. Pages count from 1. */
export async function drawPage(file: Pdf, number: number, width: number, canvas = document.createElement("canvas")) {
  const page = await file.getPage(number), whole = page.getViewport({ scale: 1 }), scale = Math.min(width / whole.width, Math.sqrt(MOST_PIXELS / (whole.width * whole.height))), view = page.getViewport({ scale });
  canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
  await page.render({ canvas, viewport: view, background: "#ffffff" }).promise;
  return canvas;
}
/** One sheet for each picture, as large as fits and turned to match the paper. */
function sheets(list: Sheet[], paper: { width: number; height: number }) {
  const wide = paper.width > paper.height;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0}.p{width:${paper.width}pt;height:${paper.height - 0.5}pt;overflow:hidden;position:relative;break-after:page}.p:last-child{break-after:auto}
    img{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);object-fit:contain}</style></head><body>${list.map((one) => {
    const turn = one.width !== one.height && (one.width > one.height) !== wide, [w, h] = turn ? [paper.height, paper.width] : [paper.width, paper.height];
    return `<div class="p"><img src="${one.src}" style="width:${w}pt;height:${h}pt${turn ? ";transform:translate(-50%,-50%) rotate(90deg)" : ""}"></div>`;
  }).join("")}</body></html>`;
}
async function drawn(files: Pdf[]) {
  const list: Sheet[] = [];
  for (const file of files) for (let at = 1; at <= file.numPages; at++) {
    const { width, height } = (await file.getPage(at)).getViewport({ scale: 1 }), canvas = await drawPage(file, at, width / POINTS * PRINT_DPI);
    list.push({ src: canvas.toDataURL("image/png"), width, height });
  }
  return list;
}
/** Prints one of the shop's own files as Chrome does. */
export async function printShopPdf(file: Pdf) { const list = await drawn([file]); if (list.length) await printPage(ownPaper(list), { ...PAPER.letter, margin: 0, own: true }); }
/** Prints one of the shop's pictures as Chrome does: up to 4×6, in the middle of the printer's paper. */
export async function printShopPicture(src: string) {
  const image = new Image(); image.src = src; await image.decode();
  const wide = image.naturalWidth > image.naturalHeight, { width, height } = PAPER.label;
  await printPage(ownPaper([{ src, width: wide ? height : width, height: wide ? width : height }], true), { ...PAPER.label, margin: 0, own: true });
}
/** Prints every page of these PDFs in one job. Without a paper size, the first page's own size is used. */
export async function printPdfs(files: Pdf[], paper?: { width: number; height: number }) {
  const list = await drawn(files);
  if (!list.length) return;
  const size = paper ?? { width: Math.min(list[0].width, list[0].height), height: Math.max(list[0].width, list[0].height) };
  await printPage(sheets(list, size), { ...size, margin: 0 });
}
/** Prints a picture on its own sheet. `src` is a data: address. */
export async function printPicture(src: string, paper: { width: number; height: number } = PAPER.label) {
  const image = new Image(); image.src = src; await image.decode();
  await printPage(sheets([{ src, width: image.naturalWidth, height: image.naturalHeight }], paper), { ...paper, margin: 0 });
}
/** Prints a page of the app's own HTML. Labels go on 4×6 paper unless asked for something else. */
export const printHtml = (html: string, paper: { width: number; height: number } = PAPER.label, margin = 0) => printPage(html, { ...paper, margin });
export const dataUrl = (bytes: Uint8Array<ArrayBuffer>, type: string) => new Promise<string>((done, fail) => { const read = new FileReader(); read.onload = () => done(String(read.result)); read.onerror = () => fail(read.error); read.readAsDataURL(new Blob([bytes], { type })); });
