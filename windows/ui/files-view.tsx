// Pictures and PDFs from the Mac: small ones beside words, and one at a time in a large window.
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, C, fade, H, HRule, MiniButton, Press, Sheet, Spacer, Spinner, Symbol as Icon, T, useKey, V } from "./kit.tsx";
import { store, type FileRef } from "./store.ts";
import { saveFile } from "./native.ts";

export type Look = { files: FileRef[]; at: number; title: string };
const RETRY = { most: 20, everyMs: 6000 };
export function usePicture(file: FileRef) {
  const [url, setUrl] = useState(""), [failed, setFailed] = useState(false);
  useEffect(() => {
    let tries = 0, timer = 0, here = true;
    // The Mac uploads pictures one at a time, so a new one can take a while to arrive.
    const load = () => void store.picture(file).then((next) => { if (here) { setUrl(next); setFailed(false); } }, () => {
      if (!here) return;
      setFailed(true);
      if (++tries < RETRY.most) timer = window.setTimeout(load, RETRY.everyMs);
    });
    setUrl(""); setFailed(false); load();
    return () => { here = false; clearTimeout(timer); };
  }, [file.id]);
  return { url, failed };
}
/** A small square picture of a file. Click to look at it. */
export function FileThumb({ file, size = 46, on, onClick }: { file: FileRef; size?: number; on?: boolean; onClick: () => void }) {
  const { url, failed } = usePicture(file);
  return <Press help={file.name} label={`Open ${file.name}`} onClick={onClick} style={{ flex: "none", justifyContent: "center", position: "relative", width: size, height: size, borderRadius: 7, overflow: "hidden", background: C.tile, color: C.muted }}>
    {url ? <img src={url} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon name={failed ? "exclamationmark.triangle" : "doc.text"} size={14} />}<i style={{ position: "absolute", inset: 0, borderRadius: 7, boxShadow: `inset 0 0 0 ${on ? 2 : 1}px ${on ? C.accent : C.line}` }} /></Press>;
}
export function AttachmentCard({ file, onClick }: { file: FileRef; onClick: () => void }) {
  const { url } = usePicture(file);
  return <button type="button" class="attachment" title={file.name} onClick={onClick}><span>{url ? <img src={url} alt="" draggable={false} /> : <Icon name="doc.richtext" size={26} color={C.muted} />}</span><T size={12.5} color={C.muted} lines={2} style={{ height: 32 }}>{file.name}</T></button>;
}
/** Files that came with a message, shown under its words. */
export const MessageFiles = ({ files, us, onLook }: { files: FileRef[]; us: boolean; onLook: (file: FileRef) => void }) => <V gap={6} pad={[3, 0, 0, 0]}><H gap={5} color={C.muted}><Icon name={us ? "arrow.up.right" : "arrow.down.left"} size={11} /><T size={12} weight={500}>{files.length === 1 ? "1 file" : `${files.length} files`} {us ? "you sent" : "received"}</T></H>
  <H gap={7} wrap>{files.map((file) => <FileThumb key={file.id} file={file} size={148} onClick={() => onLook(file)} />)}</H></V>;
/** Files the reply will take with it, each with a way to leave it out. */
export const AttachedFiles = ({ files, onLook, onRemove }: { files: FileRef[]; onLook: (file: FileRef) => void; onRemove: (file: FileRef) => void }) => <H gap={7} wrap><H gap={6} color={C.good} h={38}><Icon name="paperclip" size={13} /><T size={13} weight={600} wide>{files.length === 1 ? "Goes with this reply" : `${files.length} files go with this reply`}</T></H>
  {files.map((file) => <H key={file.id} gap={7} pad={[4, 5, 4, 4]} r={9} bg={fade(C.good, 0.14)} border={fade(C.good, 0.35)}><FileThumb file={file} size={30} onClick={() => onLook(file)} /><T size={12.5} weight={500} lines={1} style={{ maxWidth: 230 }} help={file.name}>{file.name}</T>
    <Press help="Don’t send this file" label={`Remove ${file.name}`} style={{ width: 20, height: 20, justifyContent: "center", color: C.muted }} onClick={() => onRemove(file)}><Icon name="xmark" size={10} weight={3} /></Press></H>)}</H>;

const ZOOM = { most: 6, step: 1.25 };
/** Shows photos and PDFs without leaving the app. Every file keeps the same frame. */
export function FileViewer({ look, onClose }: { look: Look; onClose: () => void }) {
  const [at, setAt] = useState(look.at), [zoom, setZoom] = useState(1), { files } = look, file = files[at], { url, failed } = usePicture(file), row = useRef<HTMLDivElement>(null), many = files.length > 1;
  const step = (by: number) => { if (many) { setAt((at + by + files.length) % files.length); setZoom(1); } };
  useEffect(() => { row.current?.children[at]?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [at]);
  const save = async () => { const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer()); await saveFile(`${file.name.replace(/\.[^.]+$/, "")}.jpg`, bytes); };
  return <Sheet label={file.name} onClose={onClose} bg={C.page}><Keys step={step} /><V style={{ width: "max(860px, 90vw)", height: "max(600px, 88vh)" }}>
    <H gap={10} pad={[0, 16]} h={54}><V gap={2}><T size={15} weight={600} lines={1}>{file.name}</T><T size={12.5} color={C.muted}>{many ? `${look.title} · ${at + 1} of ${files.length}` : look.title}</T></V><Spacer min={12} />
      {many && <><MiniButton icon="chevron.left" label="Previous file" onClick={() => step(-1)} /><MiniButton icon="chevron.right" label="Next file" onClick={() => step(1)} /></>}<MiniButton icon="square.and.arrow.down" label="Save a copy" disabled={!url} onClick={() => void save()} /><Button onClick={onClose}>Done</Button></H><HRule />
    <div class="look" onWheel={(event) => { if (event.ctrlKey) { event.preventDefault(); setZoom(Math.min(ZOOM.most, Math.max(1, zoom * (event.deltaY < 0 ? ZOOM.step : 1 / ZOOM.step)))); } }}>
      {failed ? <T color={C.muted}>{store.words("This file couldn’t be loaded. Open it on your Mac.")}</T> : url ? <img src={url} alt={file.name} draggable={false} class={file.kind} style={{ [file.kind === "pdf" ? "width" : "height"]: `${zoom * (file.kind === "pdf" ? 70 : 100)}%`, maxWidth: zoom > 1 ? "none" : undefined }} onDblClick={() => setZoom(zoom > 1 ? 1 : 2)} /> : <Spinner size={22} />}</div>
    {many && <><HRule /><div ref={row} class="hs scroll-x quiet-scroll" style={{ gap: 7, padding: "9px 16px", flex: "none" }}>{files.map((one, spot) => <FileThumb key={one.id} file={one} size={54} on={spot === at} onClick={() => { setAt(spot); setZoom(1); }} />)}</div><T size={12} color={C.quiet} center style={{ paddingBottom: 8 }}>← → other files · Esc close · Ctrl and scroll to zoom</T></>}
  </V></Sheet>;
}
/** Inside the sheet, so it hears the keys while the sheet is on top. */
function Keys({ step }: { step: (by: number) => void }) { useKey("ArrowLeft", () => step(-1)); useKey("ArrowRight", () => step(1)); return null; }
