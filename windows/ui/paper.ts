// The sheet for paper whose size only the printer knows. Sizes are in points, 72 to an inch.
export type Sheet = { src: string; width: number; height: number };
/** One sheet for each page on whatever paper the printer has, sized the way Chrome prints the website's files: actual size from the
 *  top left corner, on paper at least about as big as the page, or in the middle when all of it fits. Smaller paper gets the whole page, shrunk. Pictures only shrink. */
const NEARLY = 0.9, SAME = 0.97;
export function ownPaper(list: Sheet[], picture = false) {
  const rules = list.map(({ width: w, height: h }, at) => {
    const wide = w > h, img = `.s${at} img`, near = (across: number, down: number, much: number) => `(min-width:${across * much}pt) and (min-height:${down * much}pt)`, along = `(orientation:${wide ? "landscape" : "portrait"})`, turned = `(orientation:${wide ? "portrait" : "landscape"})`;
    return `@media ${along}{${img}{width:min(100vw,${w}pt);height:min(100vh,${h}pt)}}@media ${turned}{${img}{width:min(100vh,${w}pt);height:min(100vw,${h}pt);transform:translate(-50%,-50%) rotate(90deg)}}`
      + (picture ? "" : `@media ${along} and ${near(w, h, NEARLY)}{${img}{left:0;top:0;transform:none;width:${w}pt;height:${h}pt}}@media ${along} and ${near(w, h, SAME)}{${img}{left:50%;top:50%;transform:translate(-50%,-50%)}}@media ${turned} and ${near(h, w, NEARLY)}{${img}{width:${w}pt;height:${h}pt}}`);
  }).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0}.p{width:100vw;height:calc(100vh - 0.5pt);overflow:hidden;position:relative;break-after:page}.p:last-child{break-after:auto}
    img{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);object-fit:contain;max-width:none}${rules}</style></head><body>${list.map((one, at) => `<div class="p s${at}"><img src="${one.src}"></div>`).join("")}</body></html>`;
}
