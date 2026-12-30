// Shipping labels for one order (LabelSheet.swift) and Request boxes (BoxSheet.swift).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { board } from "./board.ts";
import { boxCount, BOXES, boxSize, unreadBoxes, type BoxRequest } from "./boxes.ts";
import { dated, stamped } from "./calendar.ts";
import { Area, Button, C, chooseFiles, Confirm, contextMenu, Field, Ghost, GhostLines, H, hex, HRule, menu, Middle, openMenu, Press, Segments, Sheet, Spacer, Spinner, Symbol as Icon, T, Tiny, useDrop, useKey, V, VRule, white } from "./kit.tsx";
import { Model, useModel } from "./model.ts";
import { copy, openLink, saveFile, send, sendForBytes, uploadForm } from "./native.ts";
import { artwork, customer, parcelLabel, SIZES, type Order } from "./orders.ts";
import { drawPage, openPdf, printPdfs, type Pdf } from "./print.ts";
import { store } from "./store.ts";

const REFRESH_MS = 10_000, MAX_UPLOAD = 25 * 1024 * 1024, MAX_TEXT = 1_000, FEW_SCANS = 5, PREVIEW_PIXELS = 1_000, PDF = "application/pdf";
const CARRIERS = ["UPS", "FedEx", "USPS", "DHL"], UNUSED = ["pre_transit", "unknown"], SHIPPED = ["in_transit", "out_for_delivery", "delivered", "available_for_pickup"];
const UNKNOWN_NUMBER = "That tracking number couldn’t be found. Check it and the carrier.", FAILED = "That didn’t go through. Check your connection and try again.";

/** One label on an order: a page scanned by the dashboard, or an older PDF file. */
type Label = { id: string; title: string; tracking: string; status: string; path: string; usable: boolean; file: string; carrier: string; /** Why it couldn't be read. */ error: string;
  /** Read, and not returned, canceled or lost. */ printable: boolean; /** The carrier doesn't have the package yet. */ unused: boolean;
  /** Goes on the box but isn't postage. Its file name starts with "Sticker". */ sticker: boolean; /** Read by the dashboard, not an older file. */ scanned: boolean };
type Scanned = { id: string; sourceFileName: string; processingStatus: string; pageNumber: number; pageCount: number; trackingNumber?: string | null; carrier?: string | null; processingError?: string | null; tracker?: { status?: string | null } | null };
type Ask = { id: string; kind: string; text: string; by: string; state: string };
type Scan = { message?: string | null; status?: string | null; datetime?: string | null; tracking_location?: { city?: string | null; state?: string | null } | null };
type Trip = { carrier?: string | null; tracking_code?: string | null; est_delivery_date?: string | null; tracking_details?: Scan[] | null };
/** The website uses the same rule. */
const isSticker = (file: string) => /^\s*sticker\b/i.test(file);
function scannedLabel(one: Scanned): Label {
  const base = { id: one.id, path: `/api/shipping/labels/${one.id}/pdf`, file: one.sourceFileName, scanned: true, carrier: "", error: "", tracking: "" };
  if (isSticker(one.sourceFileName)) return { ...base, title: "Box sticker", status: "Print it and stick it on the box", usable: true, printable: true, unused: false, sticker: true };
  const ready = one.processingStatus === "ready", state = ready && one.tracker ? one.tracker.status?.toLowerCase() ?? "" : null, unused = state !== null && UNUSED.includes(state);
  return { ...base, title: one.pageCount > 1 ? `Label ${one.pageNumber} of ${one.pageCount}` : "Label", tracking: one.trackingNumber ?? "", carrier: one.carrier ?? "", usable: ready, error: ready ? "" : one.processingError ?? "", sticker: false,
    status: ready ? parcelLabel(one.tracker?.status) : one.processingStatus === "needs_review" ? "Couldn’t read the tracking number" : "Reading…", unused, printable: unused || (state !== null && SHIPPED.includes(state)) };
}
const oldLabel = (file: string, at: number, all: string[]): Label => ({ id: file, title: all.length > 1 ? `Label ${at + 1}` : "Label", tracking: "", carrier: "", error: "", status: "PDF file", path: `/api/shipping/pdf/${encodeURIComponent(file)}`, usable: true, printable: true, unused: false, sticker: false, scanned: false, file });

class LabelDesk extends Model {
  labels: Label[] | null = null;
  requests: Ask[] | null = null;
  pages = new Map<string, { pdf: Pdf; bytes: Uint8Array }>();
  /** Labels whose PDF didn't load. */
  missed = new Set<string>();
  trip: Trip | null = null;
  working = "";
  problem = "";
  private closed = false;
  constructor(readonly order: Order) { super(); }
  get canChange() { return store.can("shipping"); }
  get canAsk() { return store.can("request-labels"); }
  say(problem: string) { this.problem = problem; this.changed(); }
  close() { this.closed = true; for (const { pdf } of this.pages.values()) void pdf.loadingTask.destroy(); this.pages.clear(); }

  async load(quietly = false) {
    const [scanned, old] = await Promise.all([send<{ labels: Scanned[] }>("/api/shipping/labels", { query: { orderId: this.order.id } }), send<{ files: string[] }>(`/api/shipping/pdfs/${encodeURIComponent(this.order.id)}`)]);
    if (this.closed) return;
    if (scanned.status !== 200 || old.status !== 200 || !scanned.data?.labels || !old.data?.files) { if (!quietly) this.say("Couldn’t load the labels. Check your connection and try again."); return; }
    if (quietly && this.working) return;
    if (!quietly) this.problem = "";
    this.labels = [...scanned.data.labels.map(scannedLabel), ...old.data.files.map(oldLabel)];
    this.changed();
    await this.loadTrip();
    for (const label of this.labels) if (!this.pages.has(label.id) && !(quietly && this.missed.has(label.id))) await this.loadPage(label);
  }
  async loadPage(label: Label) {
    this.missed.delete(label.id); this.changed();
    const bytes = await sendForBytes(label.path), pdf = bytes && await openPdf(bytes);
    if (this.closed) return void pdf?.loadingTask.destroy();
    if (bytes && pdf) this.pages.set(label.id, { pdf, bytes }); else this.missed.add(label.id);
    this.changed();
  }
  private async loadTrip() {
    const { status, data } = await send<{ trackers?: Trip[] | null }>("/api/order-tracking", { query: { orderId: this.order.id } }), last = data?.trackers?.at(-1);
    if (status === 200 && last) { this.trip = last; this.changed(); }
  }
  private async reload() { await this.load(); await board.refreshShipping(); }

  /** Reads the label again. */
  async scan(label: Label) { if (await this.change(`/api/shipping/labels/${label.id}/scan`, "POST", undefined, "Reading the label…")) await this.reload(); }
  /** Saves a tracking number someone typed. True once it is saved. */
  async track(label: Label, typed: string, carrier: string) {
    const number = typed.replace(/\s/g, "");
    if (!number || this.working) return false;
    let done = false;
    if (label.scanned) {
      const saved = await this.change<{ label?: Scanned }>(`/api/shipping/labels/${label.id}/scan`, "POST", { trackingNumber: number, carrier }, "Saving the tracking number…");
      // The website answers OK even when the carrier doesn't know the number.
      done = saved?.label?.processingStatus === "ready";
      if (saved && !done) this.say(UNKNOWN_NUMBER);
    } else {
      this.working = "Looking up the tracking number…"; this.changed();
      const { status, data } = await send<unknown>(`/api/shipping/tracker/${encodeURIComponent(number)}`, { query: { carrier } });
      this.working = "";
      if (status !== 200 || !data) { this.say(UNKNOWN_NUMBER); return false; }
      done = !!await this.change("/api/order-tracking", "POST", { orderId: this.order.id, trackers: [data] }, "Saving the tracking number…");
    }
    if (done) await this.reload();
    return done;
  }
  async loadRequests() {
    if (!this.canAsk) return;
    const { status, data } = await send<{ requests: Ask[] }>("/api/label-requests", { query: { orderId: this.order.id } });
    if (status === 200 && Array.isArray(data?.requests) && !this.closed) { this.requests = data.requests; this.changed(); }
  }
  async ask(text: string, note: boolean) { return !!await this.change("/api/label-requests", "POST", { orderId: this.order.id, kind: note ? "note" : "buy", text }, note ? "Sending…" : "Asking for the label…"); }
  takeBack() { return this.change(`/api/label-requests/${encodeURIComponent(this.order.id)}`, "DELETE", undefined, "Canceling…"); }
  async remove(label: Label) {
    if (!await this.change(label.path.replace(/\/pdf$/, ""), "DELETE", undefined, "Deleting…")) return;
    this.pages.delete(label.id);
    await this.reload();
  }
  /** The answer, or null when it didn't go through. */
  private async change<T>(path: string, method: string, json: unknown, doing: string): Promise<T | null> {
    if (this.working) return null;
    this.working = doing; this.say("");
    const { ok, data } = await send<T & { error?: string }>(path, { method, json });
    if (!ok) this.problem = data?.error ?? FAILED;
    await this.loadRequests();
    this.working = ""; this.changed();
    return ok ? data ?? {} as T : null;
  }
  async upload(files: File[]) {
    if (this.working || !this.canChange || !files.length) return;
    const doing = (text: string) => { this.working = text; this.changed(); }, stop = (text: string) => { this.working = ""; this.say(text); };
    for (const file of files) {
      doing(`Adding ${file.name}…`);
      const bytes = file.size <= MAX_UPLOAD ? new Uint8Array(await file.arrayBuffer().catch(() => new ArrayBuffer(0))) : null, pdf = bytes && await openPdf(bytes);
      if (!pdf) return stop(`${file.name} isn’t a PDF this can use.`);
      void pdf.loadingTask.destroy();
      const { ok, data } = await send<{ labels: Scanned[] }>("/api/shipping/labels/upload", { method: "POST", ...uploadForm({ orderId: this.order.id }, { field: "label", name: file.name, type: PDF, bytes: bytes! }) });
      if (!ok || !data?.labels) return stop(`Couldn’t add ${file.name}. Try again.`);
      for (const [at, label] of data.labels.entries()) { doing(`Reading label ${at + 1} of ${data.labels.length}…`); await send(`/api/shipping/labels/${label.id}/scan`, { method: "POST" }); }
    }
    await this.reload();
    this.working = ""; this.changed();
  }
  ready(chosen: Label[]) { return chosen.length > 0 && chosen.every((one) => this.pages.has(one.id)); }
  /** Prints every label, or just one. */
  print(chosen: Label[]) {
    const files = chosen.flatMap((one) => this.pages.get(one.id)?.pdf ?? []);
    if (files.length) printPdfs(files).catch(() => this.say("Couldn’t print. Check the printer and try again."));
  }
  save(label: Label) { const page = this.pages.get(label.id); if (page) void saveFile(`${customer(this.order)} ${label.title}.pdf`.replaceAll("/", "-"), page.bytes); }
}

/** Each page as large as fits, one at a time. */
function Paper({ pdf }: { pdf: Pdf }) { return <div class="ls-paper">{Array.from({ length: pdf.numPages }, (_, at) => <PaperPage key={at} pdf={pdf} number={at + 1} />)}</div>; }
function PaperPage({ pdf, number }: { pdf: Pdf; number: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { void drawPage(pdf, number, PREVIEW_PIXELS, canvas.current!).catch(() => undefined); }, [pdf, number]);
  return <div><canvas ref={canvas} width={1} height={1} aria-label={`Page ${number}`} role="img" /></div>;
}
/** The newest box's trip, with every scan. */
function TripView({ trip }: { trip: Trip }) {
  const [all, setAll] = useState(false), scans = [...(trip.tracking_details ?? [])].sort((a, b) => ((a.datetime ?? "") < (b.datetime ?? "") ? 1 : -1)), when = (at?: string | null) => (!at ? "" : Number.isNaN(Date.parse(at)) ? at : stamped(at));
  return <V gap={8}><T size={13} mono select>{[trip.carrier, trip.tracking_code].filter(Boolean).join(" · ")}</T><T size={13} color={C.muted}>Estimated delivery: {trip.est_delivery_date ? dated(trip.est_delivery_date.slice(0, 10)) : "Not available"}</T>
    {(all ? scans : scans.slice(0, FEW_SCANS)).map((scan, at) => <H key={at} gap={8} align="start"><i class="dot" style={{ width: 7, height: 7, marginTop: 5, background: at ? hex(0x475569) : C.accent }} /><V gap={1}><T size={13}>{scan.message ?? parcelLabel(scan.status)}</T>
      <T size={11.5} color={C.quiet}>{[[scan.tracking_location?.city, scan.tracking_location?.state].filter(Boolean).join(", "), when(scan.datetime)].filter(Boolean).join(" · ")}</T></V></H>)}
    {scans.length > FEW_SCANS && <Press style={{ color: C.accent, fontSize: 12.5, fontWeight: 600 }} onClick={() => setAll(!all)}>{all ? "Show less" : `Show ${scans.length - FEW_SCANS} more`}</Press>}</V>;
}
/** Types in the tracking number of a label that couldn't be read. */
function TrackingForm({ label, desk, onClose }: { label: Label; desk: LabelDesk; onClose: () => void }) {
  useModel(desk);
  const [number, setNumber] = useState(label.tracking), [carrier, setCarrier] = useState(CARRIERS.includes(label.carrier) ? label.carrier : CARRIERS[0]);
  return <Sheet stay label="Enter tracking" w={360} pad={20} onClose={onClose}><V gap={13}><T size={17} weight={700}>Enter tracking</T><span><Segments options={CARRIERS.map((one) => ({ value: one, name: one }))} selected={carrier} pick={setCarrier} /></span>
    <Field label="Tracking number" focus value={number} onInput={setNumber} />{desk.problem && <T size={13} color={C.amber}>{desk.problem}</T>}
    <H gap={8} justify="flex-end"><Button cancel onClick={onClose}>Cancel</Button><Button main disabled={!!desk.working || !number.trim()} onClick={() => void desk.track(label, number, carrier).then((done) => { if (done) onClose(); })}>Save</Button></H></V></Sheet>;
}

export function LabelSheet({ order, onClose }: { order: Order; onClose: () => void }) {
  const desk = useMemo(() => new LabelDesk(order), []), [chosen, setChosen] = useState(""), [removing, setRemoving] = useState<Label | null>(null), [typing, setTyping] = useState<Label | null>(null);
  useModel(desk, board, store);
  useEffect(() => {
    void desk.load(); void desk.loadRequests();
    const timer = setInterval(() => { void desk.loadRequests(); if (desk.labels && !desk.working) void desk.load(true); }, REFRESH_MS);
    return () => { clearInterval(timer); desk.close(); };
  }, []);
  const { over, spot } = useDrop({ files: desk.canChange ? (files) => void desk.upload(files) : undefined });
  const { labels, working, problem } = desk, current = labels?.find((one) => one.id === chosen) ?? labels?.[0], parcels = board.parcels[order.id] ?? [];
  const printable = labels?.filter((one) => one.printable) ?? [], unused = printable.some((one) => one.unused) ? printable.filter((one) => one.unused || one.sticker) : [], enter = (label: Label) => { desk.say(""); setTyping(label); };
  useKey(desk.ready(printable) ? "ctrl+p" : "", () => desk.print(printable));
  const actions = (label: Label) => menu([label.tracking && { name: "Copy tracking number", onClick: () => copy(label.tracking) }, { name: "Print", onClick: () => desk.print([label]) }, { name: "Save as PDF…", onClick: () => desk.save(label) }, desk.canChange && label.scanned && !label.sticker && { name: "Read again", onClick: () => void desk.scan(label) },
    desk.canChange && !label.sticker && { name: "Enter tracking…", onClick: () => enter(label) }, desk.canChange && "-", desk.canChange && { name: "Delete…", danger: true, onClick: () => setRemoving(label) }]);
  return <Sheet stay label="Shipping labels" w={780} h={560} onClose={onClose}><V grow {...spot} style={{ position: "relative" }}>
    <H gap={8} align="baseline" pad={[20, 22, 14, 22]}><V gap={4}><T size={20} weight={700}>Shipping labels</T><T size={14} color={C.muted}>{customer(order)} · {artwork(order)}</T></V><Spacer />
      {desk.canChange && <Button disabled={!!working} onClick={() => void chooseFiles(`.pdf,${PDF}`, true).then((files) => desk.upload(files))}><span class="iconed"><Icon name="plus" size={13} />Add PDF</span></Button>}
      {unused.length > 0 && unused.length < printable.length && <Button help="Only labels the carrier hasn’t received yet" disabled={!desk.ready(unused)} onClick={() => desk.print(unused)}>Print unused ({unused.length})</Button>}
      {printable.length > 0 && <Button disabled={!desk.ready(printable)} onClick={() => desk.print(printable)}><span class="iconed"><Icon name="printer" size={13} />{printable.length > 1 ? `Print all ${printable.length}` : "Print"}</span></Button>}</H><HRule />
    <H grow align="stretch"><V scroll gap={16} pad={16} w={300} style={{ flex: "none" }}>
        {labels ? <>{!labels.length && <T size={15} weight={600}>No label yet</T>}
          {labels.map((label) => <button type="button" key={label.id} class={`vs ls-label${label === current ? " on" : ""}`} style={{ gap: 4 }} aria-pressed={label === current} onClick={() => setChosen(label.id)} onContextMenu={contextMenu(() => actions(label))}><T size={14} weight={600}>{label.title}</T><T size={13} color={label.usable ? C.muted : C.amber}>{label.status}</T>
            {label.error && <T size={12.5} color={C.muted}>{label.error}</T>}{label.tracking && <T size={13} mono color={C.muted}>{[label.carrier, label.tracking].filter(Boolean).join(" ")}</T>}{label.file && <Middle size={12} color={C.quiet}>{label.file}</Middle>}</button>)}
          {current && !current.usable && desk.canChange && <H gap={8}><Button disabled={!!working} onClick={() => void desk.scan(current)}>Try again</Button><Button disabled={!!working} onClick={() => enter(current)}>Enter tracking…</Button></H>}
          {parcels.length > 0 && <V gap={7}><Tiny>Tracking</Tiny>{parcels.map((parcel, at) => <H key={at} gap={6}><T size={13.5} weight={600}>{parcelLabel(parcel.status)}</T><Spacer />{parcel.public_url?.startsWith("https://") && <Press style={{ color: C.sky }} onClick={() => openLink(parcel.public_url!)}>Details</Press>}</H>)}{desk.trip && <TripView trip={desk.trip} />}</V>}</>
          : !problem && <GhostLines rows={2} />}
        {desk.canAsk && <BuyLabel desk={desk} />}</V><VRule /><V grow align="center" justify="center" style={{ position: "relative" }}><Preview desk={desk} label={current} /></V></H><HRule />
    <H gap={10} h={54} pad={[0, 22]} size={13.5} style={{ flex: "none" }}>{working ? <><Spinner /><T>{working}</T></> : problem && <><T color={C.amber} lines={2}>{problem}</T>{!labels && <Button onClick={() => void desk.load()}>Try again</Button>}</>}<Spacer /><Button cancel onClick={onClose}>Done</Button></H>
    {over && desk.canChange && <div style={{ position: "absolute", inset: 4, borderRadius: 10, boxShadow: `inset 0 0 0 3px ${C.accent}`, pointerEvents: "none" }} />}</V>
    {typing && <TrackingForm label={typing} desk={desk} onClose={() => setTyping(null)} />}
    {removing && <Confirm title="Delete this label?" text="This deletes the file for everyone and can’t be undone. It doesn’t cancel the shipment or refund the postage." action="Delete" danger onYes={() => void desk.remove(removing)} onClose={() => setRemoving(null)} />}</Sheet>;
}
function Preview({ desk, label }: { desk: LabelDesk; label?: Label }) {
  const waiting = <div class="shimmer"><Ghost w={250} h={375} r={10} /></div>;
  if (!label) return !desk.labels && !desk.problem ? waiting : <V gap={9} align="center"><Icon name="barcode" size={34} color={C.quiet} /><T size={15} weight={500} color={C.muted}>{desk.canChange ? "Drop a label PDF here" : "No label yet"}</T></V>;
  const page = desk.pages.get(label.id);
  return page ? <Paper key={label.id} pdf={page.pdf} /> : desk.missed.has(label.id) ? <V gap={10} align="center"><T size={15} weight={500}>This label’s PDF couldn’t load</T><Button onClick={() => void desk.loadPage(label)}>Try again</Button></V> : waiting;
}
const ASK_STATE: Record<string, string> = { waiting: "Waiting for the shop Mac", sending: "Sending", sent: "In the Shipping chat" };
function BuyLabel({ desk }: { desk: LabelDesk }) {
  const [text, setText] = useState(""), { requests, labels, working } = desk, buy = requests?.find((one) => one.kind === "buy"), has = !!labels?.some((one) => !one.sticker);
  return <V gap={10}><HRule /><Tiny>Buy label</Tiny>{!requests || !labels ? <GhostLines rows={1} /> : <>
    {requests.map((one) => <V key={one.id} gap={3} pad={10} r={8} bg={white(0.05)}>{one.text && <T size={13.5} style={{ whiteSpace: "pre-wrap" }}>{one.text}</T>}<T size={13} color={C.muted}>{one.by} · {has && one.kind === "buy" ? "Label added" : ASK_STATE[one.state] ?? "Closed"}</T></V>)}
    {buy || !has ? <><Area label={buy ? "Tell Shipping something else" : "Instructions, such as ship date or number of boxes"} min={44} max={95} value={text} onInput={(next) => setText(next.slice(0, MAX_TEXT))} />
      <H gap={8}><Button disabled={!!working || (!!buy && !text.trim())} onClick={() => void desk.ask(text, !!buy).then((done) => { if (done) setText(""); })}>{buy ? "Send" : "Buy label"}</Button>
        {buy && (buy.state === "waiting" || store.isAdmin) && <Button disabled={!!working} onClick={() => void desk.takeBack()}>{buy.state === "waiting" ? "Cancel request" : "Clear request"}</Button>}</H>
      {!buy && <T size={12.5} color={C.muted}>Shipping buys it and adds it here. This spends money.</T>}</> : <T size={13} color={C.muted}>This order already has a label.</T>}</>}</V>;
}

// MARK: Request boxes

const MOST_BOXES = 200, MAX_NOTE = 1_000, PICTURE_WIDTH = 150;
const BOX_STATE: Record<string, string> = { waiting: "Waiting for the shop Mac", sending: "Sending" };
const boxState = ({ state, result }: BoxRequest) => (result ? (result.kind === "done" ? "Done" : "Waiting for Akiva’s answer") : BOX_STATE[state] ?? "In the Box Making chat");
const NO_SIZE = { width: "", height: "", length: "" };
/** The plan the chat drew. Pressing it opens it large. */
function BoxPicture({ one }: { one: BoxRequest }) {
  const [url, setUrl] = useState(""), [large, setLarge] = useState(false), at = one.result!.at;
  useEffect(() => {
    let here = true, made = "";
    void sendForBytes(`${BOXES}/${one.id}/picture`).then((bytes) => { if (here && bytes) setUrl((made = URL.createObjectURL(new Blob([bytes])))); });
    return () => { here = false; setUrl(""); if (made) URL.revokeObjectURL(made); };
  }, [one.id, at]);
  if (!url) return null;
  return <><Press label="Open the plan’s picture" onClick={() => setLarge(true)}><img src={url} alt="Box plan" draggable={false} style={{ display: "block", width: PICTURE_WIDTH, borderRadius: 6 }} /></Press>
    {large && <Sheet label="Box plan" onClose={() => setLarge(false)} bg={C.page}><V style={{ width: "min(980px, 94vw)", height: "min(700px, 92vh)" }}><H gap={10} pad={[0, 16]} h={54}><T size={14.5} weight={600}>{boxCount(one.quantity)} · {one.size}</T><Spacer /><Button onClick={() => setLarge(false)}>Done</Button></H><HRule />
      <V grow align="center" justify="center" pad={10} style={{ minHeight: 0 }}><img src={url} alt="Box plan" draggable={false} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", minHeight: 0 }} /></V></V></Sheet>}</>;
}
function BoxAnswer({ one }: { one: BoxRequest }) {
  const { text, sheets, buy, picture } = one.result!;
  return <V gap={4} pad={[4, 0, 0, 0]}><T size={13} style={{ whiteSpace: "pre-wrap", userSelect: "text" }}>{text}</T>{sheets !== null && <T size={13}>{sheets} cardboard sheet{sheets === 1 ? "" : "s"}</T>}{buy && <T size={13}>To buy: {buy}</T>}{picture && <BoxPicture one={one} />}</V>;
}
/** Asks the owner's Box Making chat for boxes. Nothing is ordered here. */
export function BoxSheet({ onClose }: { onClose: () => void }) {
  const [id, setId] = useState(() => crypto.randomUUID()), [finished, setFinished] = useState(false), [art, setArt] = useState(NO_SIZE), [box, setBox] = useState(NO_SIZE), [count, setCount] = useState("1"), [note, setNote] = useState(""), [recent, setRecent] = useState<BoxRequest[] | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const seen = useRef(false), quantity = Math.trunc(Number(count)) || 0, size = finished ? boxSize(box.width, box.height, box.length) : boxSize(art.width, art.height), step = (by: number) => setCount(String(Math.min(MOST_BOXES, Math.max(1, quantity + by))));
  const load = async () => {
    const { status, data } = await send<{ requests: BoxRequest[] }>(BOXES);
    if (status === 200 && Array.isArray(data?.requests)) { seen.current = true; unreadBoxes.seen(); setRecent(data.requests); } else if (!seen.current) setProblem("Couldn’t load recent requests.");
  };
  useEffect(() => { unreadBoxes.open = true; void load(); const timer = setInterval(() => void load(), REFRESH_MS); return () => { unreadBoxes.open = false; clearInterval(timer); }; }, []);
  const change = async (path: string, method: string, json?: unknown) => {
    setBusy(true); setProblem("");
    const { ok, data } = await send<{ error?: string }>(path, { method, json });
    if (!ok) setProblem(data?.error ?? "That didn’t go through. Try again.");
    await load(); setBusy(false);
    return ok;
  };
  const ask = async () => {
    if (quantity < 1 || quantity > MOST_BOXES) return setProblem(`Choose from 1 to ${MOST_BOXES} boxes.`);
    if (await change(BOXES, "POST", { id, size, text: note, quantity })) { setId(crypto.randomUUID()); (finished ? setBox : setArt)(NO_SIZE); setCount("1"); setNote(""); }
  };
  const title = (text: string) => <T size={13} weight={600} color={C.muted}>{text}</T>;
  const measured = (label: string, value: string, put: (text: string) => void) => <V key={label} gap={5} grow style={{ minWidth: 0 }}>{title(label)}<Field label={label} placeholder="—" value={value} width="100%" onInput={put} /></V>;
  return <Sheet stay label="Request boxes" w={470} h={535} onClose={onClose}><T size={20} weight={700} style={{ padding: "20px 22px 14px" }}>Request boxes</T>
    <V gap={13} pad={[0, 22, 16, 22]} size={14} style={{ flex: "none" }}><H gap={10}><Segments options={[{ value: 0, name: "Artwork" }, { value: 1, name: "Finished box" }]} selected={finished ? 1 : 0} pick={(value) => setFinished(!!value)} disabled={busy} /><Spacer />
        {!finished && <button type="button" class="sys" disabled={busy} onClick={(event) => openMenu(event, SIZES.map((name) => ({ name, onClick: () => { const [width, height] = name.split(" x "); setArt({ ...NO_SIZE, width, height }); } })))}>Preset</button>}</H>
      <H gap={12} align="end">{finished ? <>{measured("Length (in)", box.length, (length) => setBox({ ...box, length }))}{measured("Width (in)", box.width, (width) => setBox({ ...box, width }))}{measured("Height (in)", box.height, (height) => setBox({ ...box, height }))}</>
        : <>{measured("Width", art.width, (width) => setArt({ ...art, width }))}{measured("Height", art.height, (height) => setArt({ ...art, height }))}</>}
        <V gap={5}>{title("Boxes")}<H gap={4}><Field label="Boxes" value={count} width={56} style={{ textAlign: "right" }} onInput={(text) => setCount(text.replace(/\D/g, ""))} /><span class="ls-stepper"><button type="button" aria-label="More" disabled={quantity >= MOST_BOXES} onClick={() => step(1)}><Icon name="chevron.up" size={9} /></button><button type="button" aria-label="Fewer" disabled={quantity <= 1} onClick={() => step(-1)}><Icon name="chevron.down" size={9} /></button></span></H></V></H>
      <Area label="Note, such as when you need them" min={44} max={80} value={note} onInput={(text) => setNote(text.slice(0, MAX_NOTE))} /><T size={13} color={C.muted}>Goes to the Box Making chat. Nothing is ordered until it’s approved.</T></V><HRule />
    <V grow scroll gap={9} pad={[14, 22]}><Tiny>Recent requests</Tiny>{!recent ? <GhostLines rows={2} /> : !recent.length ? <T size={13.5} color={C.muted}>None yet</T> : recent.map((one) => <H key={one.id} align="start" gap={8} pad={10} r={8} bg={white(0.05)}>
      <V gap={3} grow><T size={14} weight={600}>{boxCount(one.quantity)} · {one.size}</T>{one.text && <T size={13} lines={3}>{one.text}</T>}<T size={13} color={C.muted}>{one.by} · {boxState(one)}</T>{one.result && <BoxAnswer one={one} />}</V>
      {one.state === "waiting" && (store.isAdmin || one.by === store.viewer?.name) && <Button disabled={busy} onClick={() => void change(`${BOXES}/${one.id}`, "DELETE")}>Cancel</Button>}</H>)}</V><HRule />
    <H gap={10} h={56} pad={[0, 22]} style={{ flex: "none" }}>{problem && <T size={13} color={C.amber} lines={2}>{problem}</T>}<Spacer /><Button cancel onClick={onClose}>Done</Button><Button main disabled={busy || !size} onClick={() => void ask()}>Send request</Button></H></Sheet>;
}
