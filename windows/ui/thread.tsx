import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { LIMITS } from "./config.ts";
import { openLink } from "./native.ts";
import { ordersFor } from "./orders.ts";
import { gapIn, mergeReply, type Answer, type FileRef, type Thread } from "./store.ts";
import { Chip, Icon, IconButton, Linked, Row, Sheet, Source, STATES, useCloser, usePicture, useStore, when } from "./ui.tsx";
import { OrderRow } from "./inbox.tsx";

type Panel = "" | "more" | "notes" | "files" | "saved" | "codex" | "review";

function Thumb({ file, on, onClick }: { file: FileRef; on?: boolean; onClick: () => void }) {
  const { url } = usePicture(file);
  return <button type="button" class={`thumb${on ? " on" : ""}`} aria-label={file.name} aria-pressed={on} onClick={onClick}>
    {url ? <img src={url} alt="" /> : <Icon name="file" size={26} />}{on && <i><Icon name="check" size={14} /></i>}<span>{file.name}</span></button>;
}
/** Use the arrows to move between files. Every one keeps the same frame. */
function Viewer({ files, start, onClose }: { files: FileRef[]; start: number; onClose: () => void }) {
  const [at, setAt] = useState(start), [big, setBig] = useState(false);
  const file = files[at], { url, failed } = usePicture(file), from = useRef(0), SWIPE = 50;
  const go = (step: number) => { const next = at + step; if (next >= 0 && next < files.length) { setAt(next); setBig(false); } };
  useCloser(onClose);
  useEffect(() => {
    const press = (event: KeyboardEvent) => { if (event.key === "ArrowLeft") go(-1); else if (event.key === "ArrowRight") go(1); };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  });
  return <div class="viewer" role="dialog" aria-label={file.name}>
    <header><IconButton icon="close" label="Close" onClick={onClose} /><span class="grow">{file.name}</span><small>{at + 1} of {files.length}</small></header>
    <div class={`stage${big ? " big" : ""}`} onTouchStart={(event) => { from.current = event.touches[0].clientX; }}
      onTouchEnd={(event) => { const moved = event.changedTouches[0].clientX - from.current; if (!big && Math.abs(moved) > SWIPE) go(moved < 0 ? 1 : -1); }}>
      {failed ? <p>This file couldn’t be loaded.</p> : !url ? <p>Loading…</p> 
        : <img src={url} alt={file.name} onClick={() => setBig(!big)} />}
    </div>
    {files.length > 1 && <footer><IconButton icon="back" label="Previous file" onClick={() => go(-1)} /><IconButton icon="next" label="Next file" onClick={() => go(1)} /></footer>}
  </div>;
}

export function Conversation({ id, onBack, onOrder }: { id: string; onBack: () => void; onOrder: (id: string) => void }) {
  const store = useStore();
  const thread = store.threads.find((one) => one.id === id);
  const [panel, setPanel] = useState<Panel>(""), [look, setLook] = useState<number | null>(null), [all, setAll] = useState(false);
  const page = useRef<HTMLElement>(null);
  const last = thread?.messages[thread.messages.length - 1]?.id;
  useLayoutEffect(() => { page.current?.scrollTo(0, page.current.scrollHeight); }, [id, last]);
  if (!thread) return <><header class="bar"><IconButton icon="back" label="Back" onClick={onBack} /><h1>Conversation</h1></header><main class="page"><p class="note">This conversation is no longer in the inbox.</p></main></>;
  const hidden = all ? 0 : Math.max(0, thread.messages.length - LIMITS.messagesShown);
  const matches = ordersFor(thread, store.orders ?? []).slice(0, 3);
  const mark = (how: string) => { setPanel(""); void store.tell("mark", thread, { how }, store.macAwake ? "Saving on your Mac…" : "Saved. Your Mac makes the change when it wakes."); };
  const files = store.filesOf(thread), show = (file: FileRef) => setLook(thread.files.indexOf(file));
  const open = ["ready", "needs"].includes(thread.state), settled = !["pending", "sending"].includes(thread.state);
  const cameWith = (marks: string[] = []) => thread.files.filter((file) => marks.includes(file.mark));
  const placed = new Set([...thread.messages.flatMap((line) => line.files ?? []), ...(open ? files : [])]), rest = thread.files.filter((file) => !placed.has(file.mark));
  const closeFiles = () => { setPanel(""); store.savePick(thread); };
  return <>
    <header class="bar">
      <IconButton icon="back" label="Back" onClick={onBack} />
      <div class="grow"><h1>{thread.name}</h1><p><Source name={thread.source} /> {thread.subject}</p></div>
      <IconButton icon="more" label="More" onClick={() => setPanel("more")} />
    </header>
    <main class="chat" ref={page}>
      {matches.map(({ order, sure }) => <div class="match" key={order.id}>{!sure && <small>Same name, may be a different order</small>}<OrderRow order={order} onOpen={onOrder} stage /></div>)}
      {thread.shipment && <div class="card ship"><b>{thread.shipment.title}</b>{thread.shipment.eta && <small>{thread.shipment.eta}</small>}
        {thread.shipment.links.map((one) => <button type="button" class="link" key={one.number} onClick={() => openLink(one.url)}>Track {one.number}</button>)}</div>}
      {hidden > 0 && <button type="button" class="link center" onClick={() => setAll(true)}>Show {hidden} earlier message{hidden === 1 ? "" : "s"}</button>}
      {!thread.messages.length && <p class="muted">{thread.summary || "Open the original to read this one."}</p>}
      {thread.messages.slice(hidden).map((line) => <article key={line.id} class={line.us ? "bubble us" : "bubble"}>
        <header><b>{thread.notice ? "Order details" : line.us ? "You" : thread.name}</b><time>{when(line.at, true)}</time></header><p>{line.body ? <Linked text={line.body} /> : "Text unavailable. Check the original message."}</p>
        <Came files={cameWith(line.files)} us={line.us} onLook={show} /></article>)}
      {!!rest.length && <><small class="muted">Other files saved with this conversation</small><div class="strip">{rest.map((file) => <Thumb key={file.id} file={file} onClick={() => show(file)} />)}</div></>}
      {thread.state === "pending" && <p class="note warn">Check whether Gmail sent your last reply before trying again.</p>}
    </main>
    <Composer key={thread.id} thread={thread} files={files} setPanel={setPanel} open={open} onUndo={() => mark("undo")} />

    {look !== null && <Viewer files={thread.files} start={look} onClose={() => setLook(null)} />}
    {panel === "more" && <Sheet title={thread.name} onClose={() => setPanel("")}>
      {settled && ["ready", "needs", "alert"].includes(thread.state) && <Row icon="check" title="Mark as read" detail="No reply needed. Comes back if the customer writes again." onClick={() => mark("read")} />}
      {open && <Row icon="send" title="Mark as sent" detail="You already replied somewhere else. Nothing is sent." onClick={() => mark("sent")} />}
      <Row icon="pin" title={thread.pinned ? "Unpin" : "Pin"} onClick={() => { setPanel(""); void store.tell("pin", thread, { on: !thread.pinned }); }} />
      <Row icon="file" title="Notes" detail={thread.note ? thread.note.slice(0, 80) : "Summary and private notes"} onClick={() => setPanel("notes")} />
      {thread.link && <Row icon="out" title="Open original" onClick={() => { setPanel(""); openLink(thread.link); }} />}
    </Sheet>}
    {panel === "notes" && <Notes thread={thread} onClose={() => setPanel("")} />}
    {panel === "files" && <Sheet title="Attach files" onClose={closeFiles}><p class="copy">Checked files go with this reply.</p><div class="thumbs">{thread.files.map((file) => <Thumb key={file.id} file={file} on={files.includes(file.mark)}
      onClick={() => store.pick(thread, file.mark)} />)}</div><button type="button" class="primary wide" onClick={closeFiles}>Done</button></Sheet>}
    {panel === "saved" && <Sheet title="Saved replies" onClose={() => setPanel("")}>
      {(store.desk?.savedReplies ?? []).map((one) => <Row key={one.id} title={one.title} detail={one.text} onClick={() => { store.write(thread, mergeReply(one.text, store.draftOf(thread), thread.name)); setPanel(""); }} />)}</Sheet>}
    {panel === "codex" && <Codex thread={thread} onClose={() => setPanel("")} />}
    {panel === "review" && <Review thread={thread} files={files} onClose={() => setPanel("")} />}
  </>;
}

/** The files that came with one message. */
function Came({ files, us, onLook }: { files: FileRef[]; us: boolean; onLook: (file: FileRef) => void }) {
  if (!files.length) return null;
  return <div class="came"><small><Icon name="clip" size={13} />{files.length} file{files.length === 1 ? "" : "s"} {us ? "you sent" : "received"}</small>
    <div class="thumbs">{files.map((file) => <Thumb key={file.id} file={file} onClick={() => onLook(file)} />)}</div></div>;
}
function Going({ thread, files, onClick }: { thread: Thread; files: string[]; onClick?: () => void }) {
  const names = thread.files.filter((file) => files.includes(file.mark)).map((file) => file.name);
  if (!names.length) return null;
  const inside = <><Icon name="clip" size={16} /><span class="grow"><b>{names.length === 1 ? "Goes" : `${names.length} files go`} with this reply</b><small>{names.join(", ")}</small></span></>;
  return onClick ? <button type="button" class="going" onClick={onClick}>{inside}</button> : <span class="going">{inside}</span>;
}

function Composer({ thread, files, setPanel, open, onUndo }: { thread: Thread; files: string[]; setPanel: (panel: Panel) => void; open: boolean; onUndo: () => void }) {
  const store = useStore();
  const [focused, setFocused] = useState(false);
  const body = store.draftOf(thread), old = store.oldDraftOf(thread), gap = gapIn(body), send = store.sendOf(thread);
  const box = useRef<HTMLTextAreaElement>(null);
  const MIN = 84, MAX = 260;
  useLayoutEffect(() => { const area = box.current; if (!area) return; area.style.height = "0"; area.style.height = `${Math.min(MAX, Math.max(MIN, area.scrollHeight))}px`; }, [body, focused]);
  const onWay = send && ["saving", "waiting", "taken"].includes(send.state);
  if (onWay || thread.state === "sending") {
    const parked = send?.state === "waiting" && !store.macAwake, unsure = send?.state === "saving" && store.offline, stopping = store.stopping(thread);
    // An email can only be taken back before the Mac has it.
    const can = !stopping && (send?.state === "waiting" || (send?.type === "send" && send.state === "taken") || (!onWay && !!thread.stop));
    return <footer class="composer busy">{parked ? <Icon name="pause" /> : <i class="spin" />}<span class="grow"><b>{unsure ? "Not confirmed yet" : stopping ? "Stopping this reply…" : parked ? "Waiting for your Mac to wake up" : thread.sending || "Sending…"}</b>
      <small>{unsure ? "You’re offline. The app checks whether this went out when you’re back." : parked ? "It sends by itself then. You can cancel until it does." : (send?.body ?? body).slice(0, 120)}</small><Going thread={thread} files={send?.files ?? []} /></span>
      {can && <button type="button" class="plain" onClick={() => void store.cancel(thread)}>Cancel</button>}</footer>;
  }
  if (!open || !thread.reply) return <footer class="composer busy"><Chip kind={thread.state}>{STATES[thread.state] ?? thread.state}</Chip><span class="grow muted">{open && !thread.reply ? "This one can’t be answered from the app." : ""}</span>
    {(thread.markedSent || thread.state === "closed") && <button type="button" class="plain" onClick={onUndo}>Put back in inbox</button>}</footer>;
  const trouble = send && (send.state === "failed" || (send.state === "done" && send.answer && !send.answer.ok)) ? send.answer?.message : thread.problem;
  const can = !!body.trim() && !gap && body.length <= LIMITS.reply && !store.unpaired;
  const go = () => { box.current?.blur(); if (thread.reply === "etsy") void store.send(thread, body, files); else setPanel("review"); };
  return <footer class={`composer${focused ? " focus" : ""}`}>
    {old && old !== body && <div class="old"><span class="grow">The customer wrote again. Your earlier draft is saved.</span><button type="button" class="plain" onClick={() => store.write(thread, old)}>Use it</button></div>}
    <textarea ref={box} value={body} placeholder={`Reply to ${thread.name}`} aria-label={`Reply to ${thread.name}`} autocapitalize="sentences"
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onInput={(event) => store.write(thread, event.currentTarget.value)} />
    {gap && <p class="hint">Fill in {gap} before sending.</p>}
    {trouble && <p class="hint">{trouble}</p>}
    <Going thread={thread} files={files} onClick={() => setPanel("files")} />
    <div class="tools">
      <button type="button" class="codex" onClick={() => setPanel("codex")}><Icon name="spark" size={16} />Ask Codex</button>
      {!!store.desk?.savedReplies.length && <IconButton icon="chat" label="Saved replies" onClick={() => setPanel("saved")} />}
      {!!thread.files.length && <button type="button" class="icon" aria-label="Attach files" onClick={() => setPanel("files")}><Icon name="clip" />{!!files.length && <i class="count">{files.length}</i>}</button>}
      <span class="grow" />
      <button type="button" class="primary" disabled={!can} onClick={go}>{thread.reply === "etsy" ? "Send" : "Review"}</button>
    </div>
  </footer>;
}

function Notes({ thread, onClose }: { thread: Thread; onClose: () => void }) {
  const store = useStore(), [note, setNote] = useState(thread.note), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); const saved = await store.tell("note", thread, { note, before: thread.note }); setBusy(false); if (saved) onClose(); };
  return <Sheet title="Notes" onClose={onClose}>
    {thread.summary && <><h3>What’s happening</h3><p class="copy">{thread.summary}</p></>}
    {thread.notes && <><h3>Details</h3><p class="copy">{thread.notes}</p></>}
    <h3>Private notes</h3><textarea class="field" rows={5} aria-label="Private notes" value={note} onInput={(event) => setNote(event.currentTarget.value)} />
    <button type="button" class="primary wide" disabled={busy || note === thread.note} onClick={() => void save()}>Save</button>
  </Sheet>;
}

function Codex({ thread, onClose }: { thread: Thread; onClose: () => void }) {
  const store = useStore(), [words, setWords] = useState(""), [busy, setBusy] = useState(false), [answer, setAnswer] = useState<Answer | null>(null);
  const draft = store.draftOf(thread);
  const ask = async () => { setBusy(true); setAnswer(null); setAnswer(await store.answer(await store.ask("revise", thread, { request: words.trim(), draft }))); setBusy(false); };
  return <Sheet title="Ask Codex" onClose={onClose}>
    {answer?.ok ? <><h3>New version</h3><p class="copy proposal">{answer.reply}</p>
      <div class="pair"><button type="button" class="secondary" onClick={() => setAnswer(null)}>Try again</button><button type="button" class="primary" onClick={() => { store.write(thread, answer.reply ?? draft); onClose(); }}>Use this</button></div></>
      : <><textarea class="field" rows={3} maxLength={LIMITS.directions} placeholder="Make it shorter and mention the ship date" aria-label="What should change" value={words} onInput={(event) => setWords(event.currentTarget.value)} disabled={busy} />
        <div class="quick">{["Shorter", "Warmer", "More direct"].map((one) => <button type="button" key={one} onClick={() => setWords(`Make it ${one.toLowerCase()}.`)} disabled={busy}>{one}</button>)}</div>
        {answer && <p class="hint">{answer.message}</p>}{!store.macAwake && <p class="hint">This needs your Mac awake.</p>}
        <button type="button" class="primary wide" disabled={busy || !words.trim() || !store.macAwake || draft.length > LIMITS.codexDraft} onClick={() => void ask()}>{busy ? "Codex is writing…" : "Rewrite"}</button></>}
  </Sheet>;
}

/** Gmail replies show the exact recipient, as the Mac app does, before anything is sent. */
function Review({ thread, files, onClose }: { thread: Thread; files: string[]; onClose: () => void }) {
  const store = useStore(), body = useRef(store.draftOf(thread)).current;
  const [answer, setAnswer] = useState<Answer | null>(null), [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    setAnswer(null);
    if (!store.macAwake) { setAnswer({ ok: false, message: "Your Mac needs to be awake to send email. Your draft is saved." }); return; }
    void store.ask("prepare", thread, { body, files, seen: thread.attach }).then((ask) => store.answer(ask)).then((next) => { if (here) setAnswer(next); });
    return () => { here = false; };
  }, [tries]);
  const chosen = thread.files.filter((file) => files.includes(file.mark));
  return <Sheet title="Review email" onClose={onClose}>
    {!answer ? <p class="wait"><i class="spin" />Checking the recipient…</p> : !answer.ok ? <><p class="hint">{answer.message}</p><button type="button" class="secondary wide" onClick={() => setTries(tries + 1)}>Try again</button></> : <>
      <dl><dt>To</dt><dd>{answer.recipient}</dd><dt>Subject</dt><dd>{answer.subject}</dd>{!!chosen.length && <><dt>Files</dt><dd>{chosen.map((file) => file.name).join(", ")}</dd></>}</dl>
      <p class="copy proposal">{body}</p>
      <button type="button" class="primary wide" onClick={() => { void store.ask("confirm", thread, { token: answer.token, body, files }); onClose(); }}>Send email</button></>}
  </Sheet>;
}
