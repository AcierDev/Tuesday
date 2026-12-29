// Tasks. They live on the Mac, so every press here asks it. The Mac app's RemindersPanel, ReminderEditor and TaskSteps.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { days } from "./days.ts";
import type { DailyLine, DeskCommand, Task, TaskLookup, TaskOption } from "./desk-types.ts";
import { Button, C, Checkbox, Confirm, fade, Field, H, hex, menu, openMenu, Picker, PillButton, placeOf, Popover, Press, SearchField, Sheet, Spacer, Spinner, Symbol as Icon, T, V, white, Area } from "./kit.tsx";
import { mac } from "./mac-data.ts";
import { useModel } from "./model.ts";
import { copy, openLink } from "./native.ts";
import { nav } from "./nav.ts";
import { inbox } from "./shelves.ts";
import { store, type Thread } from "./store.ts";

const HOLD_MS = 2000, HINT_MS = 1600, UNDO_MS = 8000, HOUR_MS = 3_600_000, TICK_MS = 30_000, TELL_MOST = 1000, MORNING = "08:00";
const ORANGE = hex(0xff9f0a), IRIS = hex(0xb6a2ff), SUN = hex(0xffc56f), LIGHT = hex(0xb9d9ff);
const tell = (command: DeskCommand) => store.command(command);
const tomorrow = () => days.moment(days.shift(days.today(), 1), MORNING).toISOString();
/** The Mac names tasks with capital letters. */
const taskId = () => crypto.randomUUID().toUpperCase();
/** The time now, so a task moves to Overdue by itself. */
export function useNow() { const [now, set] = useState(Date.now()); useEffect(() => { const timer = setInterval(() => set(Date.now()), TICK_MS); return () => clearInterval(timer); }, []); return now; }

/** What a screen shows until the Mac shares its part. */
export function NeedsMac({ name, icon, onSetup }: { name: string; icon: string; onSetup: () => void }) {
  const waiting = store.paired && !store.unpaired && !mac.older;
  return <V grow align="center" justify="center" gap={12} style={{ height: "100%" }}>{waiting ? <Spinner size={22} /> : <><Icon name={icon} size={34} color={C.accent} /><T size={17} weight={600}>{mac.older ? "Update Everwood Inbox on your Mac" : store.words(`${name} come from your Mac`)}</T>
    <T size={14} color={C.muted} center style={{ maxWidth: 420 }}>{mac.older ? `The version there doesn’t share ${name.toLowerCase()} yet.` : store.words("Connect this computer to Everwood Inbox on your Mac to see them here.")}</T>{!mac.older && <Button onClick={onSetup}>{store.words("Connect to your Mac")}</Button>}</>}</V>;
}

// MARK: Adding and changing one

export function TaskEditor({ task, thread, at, onClose }: { task?: Task; thread?: Thread; at?: DOMRect; onClose: () => void }) {
  const [title, setTitle] = useState(task?.title ?? ""), [due, setDue] = useState(task && !task.anytime && task.due ? task.due : tomorrow()), [anytime, setAnytime] = useState(task?.anytime ?? false), [talk, setTalk] = useState(task?.thread ?? thread?.id ?? ""), [busy, setBusy] = useState(false);
  const ready = !busy && !mac.tasks?.readOnly && !!title.trim() && (anytime || !!due), passed = !anytime && !!due && Date.parse(due) <= Date.now();
  const save = async () => { if (!ready) return; setBusy(true); const answer = await tell({ type: "task.save", task: task?.id ?? taskId(), new: !task, title: title.trim(), due: anytime ? "" : new Date(Math.floor(Date.parse(due) / 60_000) * 60_000).toISOString(), anytime, thread: talk }); setBusy(false); if (answer.ok) onClose(); };
  const preset = (name: string, next: () => string) => <Press style={{ height: 25, padding: "0 10px", borderRadius: 99, fontSize: 12, fontWeight: 500, color: LIGHT, background: fade(C.accent, 0.12) }} onClick={() => { setDue(next()); setAnytime(false); }}>{name}</Press>;
  const form = <V gap={12} pad={16} w={350} size={13}><H gap={7}><Icon name="checklist" size={15} color={IRIS} /><T size={16} weight={600}>{task ? "Edit task" : "New task"}</T><Spacer /><T size={12} color={C.muted}>Las Vegas time</T></H>
    <Area focus label="What needs doing?" value={title} onInput={setTitle} min={38} max={98} style={{ fontSize: 15, padding: 10 }} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void save(); } }} />
    <H gap={10} minH={26}><Checkbox on={!anytime} onChange={(on) => setAnytime(!on)}>When</Checkbox>{anytime ? <T color={C.muted}>No set time, no alert</T> : <Field type="datetime-local" label="When" value={due ? `${days.of(due)}T${days.time(due)}` : ""} onInput={(text) => { const [day, clock] = text.split("T"); setDue(day && clock ? days.moment(day, clock).toISOString() : ""); }} />}</H>
    <H gap={7}>{preset("In an hour", () => new Date(Date.now() + HOUR_MS).toISOString())}{preset("Tomorrow at 8 AM", tomorrow)}</H>
    {!!store.threads.length && <H gap={8}><Icon name="bubble.left" size={14} color={C.muted} /><div class="grow"><Picker label="Conversation" width={290} selected={talk} pick={setTalk} options={[{ value: "", name: "No conversation" }, ...store.threads.map((one) => ({ value: one.id, name: `${one.name}  ·  ${one.subject}` }))]} /></div></H>}
    {passed && <T color={ORANGE}>This time has passed. It will appear under Overdue.</T>}{task && task.apple === "linked" && <T color={C.muted}>Edits also update the linked Apple reminder.</T>}{mac.tasks?.warning && <T color={ORANGE}>{mac.tasks.warning}</T>}
    <H gap={8} justify="flex-end"><Button cancel onClick={onClose}>Cancel</Button><Button main disabled={!ready} onClick={() => void save()}>{busy ? "Saving…" : task ? "Save" : "Add"}</Button></H></V>;
  return at ? <Popover at={at} onClose={onClose}>{form}</Popover> : <Sheet label={task ? "Edit task" : "New task"} onClose={onClose}>{form}</Sheet>;
}

// MARK: One task

/** Works only after being held. It fills up meanwhile, and letting go early changes nothing. */
function HoldButton({ name, action }: { name: string; action: () => void }) {
  const [holding, setHolding] = useState(false), [hint, setHint] = useState(false), timer = useRef(0);
  const start = () => { if (holding) return; setHint(false); setHolding(true); clearTimeout(timer.current); timer.current = window.setTimeout(() => { setHolding(false); action(); }, HOLD_MS); };
  const stop = () => { if (!holding) return; clearTimeout(timer.current); setHolding(false); setHint(true); timer.current = window.setTimeout(() => setHint(false), HINT_MS); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return <button type="button" class={`hold${holding ? " on" : ""}`} aria-label={name} title="Press and hold for 2 seconds. It leaves the list without being marked done." onPointerDown={(event) => { if (event.button === 0) start(); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
    onKeyDown={(event) => { if ((event.key === " " || event.key === "Enter") && !event.repeat) { event.preventDefault(); start(); } }} onKeyUp={stop} onBlur={stop}><i style={{ transitionDuration: holding ? `${HOLD_MS}ms` : "200ms" }} /><span>{holding ? "Keep holding" : hint ? "Hold 2 seconds" : name}</span></button>;
}
const Chip = ({ name, icon, ink, fill, help, onClick }: { name: string; icon: string; ink: string; fill: string; help?: string; onClick: (event: MouseEvent) => void }) => <button type="button" class="chip" title={help} style={{ color: ink, background: fade(fill, 0.12) }} onClick={onClick}><Icon name={icon} size={11} />{name}</button>;
const OpenPage = ({ url }: { url: string }) => <Chip name="Open page" icon="arrow.up.right" ink={hex(0xffd29a)} fill={hex(0xffbf70)} help={url} onClick={() => openLink(url)} />;
const OPTION: Record<TaskOption["act"], string> = { payroll: "dollarsign.circle", reply: "doc.on.doc", find: "magnifyingglass", look: "magnifyingglass", done: "checkmark" };
const Circle = ({ done, size, name, onClick }: { done: boolean; size: number; name?: string; onClick: () => void }) => <Press help={done ? "Reopen" : "Complete"} label={name ? `${done ? "Reopen" : "Complete"} ${name}` : done ? "Reopen task" : "Complete task"} style={{ flex: "none", color: done ? C.accent : C.muted }} onClick={onClick}><Icon name={done ? "checkmark.circle.fill" : "circle"} size={size} /></Press>;

/** The words of a reply or decision, shown and editable before anything happens. */
function TaskWords({ task, option, at, onClose }: { task: Task; option: Pick<TaskOption, "act" | "label" | "text">; at: DOMRect; onClose: () => void }) {
  const [text, setText] = useState(option.text), payroll = option.act === "payroll", blank = /\[[^\]]+\]/.test(text), ready = !!text.trim() && !blank;
  return <Popover at={at} onClose={onClose} w={340}><V gap={11} pad={15}><T size={15} weight={600}>{payroll ? "Tell Gusto Payroll" : option.label}</T><Area focus label="Words" placeholder="" value={text} onInput={setText} min={56} max={180} style={{ fontSize: 14, padding: 10 }} />
    <T size={12.5} color={blank ? ORANGE : C.muted}>{blank ? "Fill in the [blanks] first." : payroll ? "The task waits under Acknowledged until payroll clears it." : "Copy it, then paste it where they asked."}</T>
    <H gap={8} justify="flex-end">{payroll ? <Button main disabled={!ready} onClick={() => { void tell({ type: "task.payroll", task: task.id, title: task.title, text }); onClose(); }}>Send</Button>
      : <><Button disabled={!ready} onClick={() => { copy(text); onClose(); }}>Copy</Button>{!task.handoff && <Button main disabled={!ready} onClick={() => { copy(text); onClose(); void tell({ type: "task.done", task: task.id, on: true }); }}>Copy and finish task</Button>}</>}</H></V></Popover>;
}
function TaskTell({ task, at, onClose }: { task: Task; at: DOMRect; onClose: () => void }) {
  const [text, setText] = useState(""), send = () => { if (!text.trim()) return; void tell({ type: "task.tell", task: task.id, title: task.title, text: text.trim() }); onClose(); };
  return <Popover at={at} onClose={onClose} w={320}><H gap={8} pad={13} align="end"><Area plain focus label="What’s changed?" value={text} onInput={(next) => setText(next.slice(0, TELL_MOST))} min={22} max={110} style={{ flex: 1, fontSize: 14 }} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); } }} />
    <Press label="Update task" disabled={!text.trim()} style={{ color: C.accent }} onClick={send}><Icon name="arrow.up.circle.fill" size={20} /></Press></H></Popover>;
}
function TaskSteps({ task }: { task: Task }) {
  const [words, setWords] = useState<{ at: DOMRect; option: Pick<TaskOption, "act" | "label" | "text"> } | null>(null), [telling, setTelling] = useState<DOMRect | null>(null), done = task.completed, { busy } = task;
  const known = (option: TaskOption) => task.lookups.some((one) => one.act === option.act && one.text === option.text && !one.failed) || (option.act === "find" && task.parts.some((part) => part.link && option.text.toLowerCase().includes(part.title.toLowerCase())));
  const press = (option: TaskOption, event: MouseEvent) => { if (option.act === "done") void tell({ type: "task.done", task: task.id, on: true }); else if (option.act === "find" || option.act === "look") void tell({ type: "task.look", task: task.id, act: option.act, text: option.text }); else setWords({ at: placeOf(event), option }); };
  const finding = (look: TaskLookup) => <H gap={8} align="start" key={look.key}>{look.found ? <Icon name="checkmark.circle" size={13} color={C.accent} style={{ marginTop: 2 }} /> : !look.failed && <Spinner size={13} />}<V gap={6}><T size={13} color={look.failed ? ORANGE : look.found ? C.text : C.muted} select>{look.status}</T>
    {look.found && look.act === "look" && <Chip name="Use answer" icon="doc.on.doc" ink={LIGHT} fill={C.accent} onClick={(event) => setWords({ at: placeOf(event), option: { act: "reply", label: "Use answer", text: look.result } })} />}</V>{look.url && <OpenPage url={look.url} />}<Press help="Remove" label="Remove lookup" style={{ color: C.quiet, marginTop: 3 }} onClick={() => void tell({ type: "task.forget", task: task.id, key: look.key })}><Icon name="xmark" size={10} /></Press></H>;
  return <>{task.parts.map((part, index) => <H gap={7} key={index}><Circle done={part.done} size={14} name={part.title} onClick={() => void tell({ type: "task.part", task: task.id, index, title: part.title, on: !part.done })} /><T size={13.5} color={part.done ? C.muted : C.text} style={{ textDecoration: part.done ? "line-through" : undefined }}>{part.title}</T>{part.link && <OpenPage url={part.link} />}</H>)}
    {!done && task.lookups.map(finding)}{!done && task.handoff && <T size={13} color={task.handoff.trouble ? ORANGE : C.muted} help={task.handoff.text}>{task.handoff.trouble || task.handoff.status}</T>}
    {busy ? <H gap={7}><Spinner size={13} /><T size={13} color={C.muted}>Working on it…</T></H> : !done && <H gap={7} wrap>{task.link && <OpenPage url={task.link} />}{task.options.map((option, at) => !(task.aside && option.act === "payroll") && !known(option) && <Chip key={at} name={option.label} icon={OPTION[option.act]} ink={LIGHT} fill={C.accent} help={option.text} onClick={(event) => press(option, event)} />)}
      {task.handoff && <Chip name="Take back" icon="arrow.uturn.backward" ink={C.muted} fill={white(1)} onClick={() => void tell({ type: "task.takeBack", task: task.id })} />}<Chip name="Tell GPT" icon="sparkles" ink={hex(0xcabdff)} fill={IRIS} help="Say what’s changed, such as “already ordered the tape”" onClick={(event) => setTelling(placeOf(event))} /></H>}
    {task.problem && <T size={13} color={ORANGE}>{task.problem}</T>}{task.said && <H gap={6} size={12.5}><T color={C.muted} lines={1}>{task.said}</T><Press style={{ color: C.accent, flex: "none" }} onClick={() => void tell({ type: "task.undo", task: task.id })}>Undo</Press></H>}
    {words && <TaskWords task={task} option={words.option} at={words.at} onClose={() => setWords(null)} />}{telling && <TaskTell task={task} at={telling} onClose={() => setTelling(null)} />}</>;
}
type Gone = { task?: string; text: string };
function TaskRow({ task, now, onIgnore }: { task: Task; now: number; onIgnore: (what: Gone) => void }) {
  const [editing, setEditing] = useState(false), [removing, setRemoving] = useState(false), [apple, setApple] = useState<{ list: string; token: string } | null>(null), [asking, setAsking] = useState(false), done = task.completed, overdue = !task.anytime && !done && Date.parse(task.due) <= now, linked = task.thread && store.threads.some((one) => one.id === task.thread);
  const add = async () => { setAsking(true); const answer = await tell({ type: "task.apple", task: task.id }); setAsking(false); if (answer.ok && answer.token) setApple({ list: answer.recipient ?? "Reminders", token: answer.token }); };
  const more = (event: MouseEvent) => openMenu(event, menu([{ name: "Edit task…", onClick: () => setEditing(true) }, ...(done ? [] : [{ name: "Snooze one hour", onClick: () => void tell({ type: "task.snooze", task: task.id, due: new Date(Date.now() + HOUR_MS).toISOString() }) }, { name: "Tomorrow at 8 AM", onClick: () => void tell({ type: "task.snooze", task: task.id, due: tomorrow() }) }]), ...(!store.isAdmin ? [] : ["-" as const,
    task.apple === "pending" ? { name: "I checked Apple Reminders and found no copy", onClick: () => void tell({ type: "task.appleFix", task: task.id, how: "clear" }) } : task.apple === "outdated" ? { name: "Update Apple reminder", onClick: () => void tell({ type: "task.appleFix", task: task.id, how: "update" }) } : task.apple === "" && !done && { name: "Add to Apple Reminders…", disabled: asking, onClick: () => void add() },
    { name: "Delete from Inbox…", danger: true, onClick: () => setRemoving(true) }])]));
  return <H gap={12} pad={14} r={11} bg={C.tile} style={{ flex: "none" }}><Circle done={done} size={20} onClick={() => void tell({ type: "task.done", task: task.id, on: !done })} />
    <V gap={6} grow><Press help="Edit task" style={{ textAlign: "left", fontSize: 14.5, fontWeight: 500, color: done ? C.muted : C.text, textDecoration: done ? "line-through" : undefined }} onClick={() => setEditing(true)}>{task.title}</Press>{task.note && !done && <T size={13} color={C.muted} select>{task.note}</T>}<TaskSteps task={task} />
      <H gap={10} size={10} color={C.muted}>{(!task.anytime || !task.source) && <T color={overdue ? ORANGE : C.muted} wide>{task.anytime ? "No set time" : days.when(task.due, new Date(now))}</T>}{task.source && <T lines={1}>{task.source}</T>}{task.uncertain && !done && <T color={ORANGE} wide>May already be done</T>}
        {linked && <Press help="Open conversation" style={{ gap: 6, color: C.accent }} onClick={() => { inbox.jump(task.thread); nav.go("inbox"); }}><Icon name="bubble.left" size={11} />{task.threadName}</Press>}{task.apple === "linked" && <span title="Linked to Apple Reminders"><Icon name="checklist" size={11} /></span>}</H>
      {!store.isAdmin ? null : task.apple === "pending" ? <T size={10} color={ORANGE}>Check Apple Reminders before adding another copy.</T> : task.apple === "outdated" && <T size={10} color={ORANGE}>Apple Reminders needs an update.</T>}</V>
    {!done && !task.aside && <HoldButton name="Ignore" action={() => onIgnore({ task: task.id, text: task.title })} />}{store.isAdmin && !done && task.apple === "" && <Press help="Add to Apple Reminders" disabled={asking} style={{ color: C.muted, flex: "none" }} onClick={() => void add()}><Icon name="iphone" size={16} /></Press>}
    <Press label="More" style={{ width: 24, height: 24, justifyContent: "center", color: C.accent, flex: "none" }} onClick={more}><Icon name="ellipsis" size={14} /></Press>
    {editing && <TaskEditor task={task} onClose={() => setEditing(false)} />}{removing && <Confirm danger title="Delete from Everwood Inbox?" text={task.apple === "" ? "This removes the task and its Mac alert." : "This removes the task here only. The Apple Reminders copy will remain."} action="Delete" onYes={() => void tell({ type: "task.delete", task: task.id, title: task.title })} onClose={() => setRemoving(false)} />}
    {apple && <Confirm title={`Add to “${apple.list}”?`} text={`“${task.title}”\n${task.anytime ? "No set time" : days.when(task.due)}\n\nCheck that this is your private list. This adds the title and time. Edits and completion here update that reminder.`} action="Add to Apple Reminders" onYes={() => void tell({ type: "task.appleAdd", task: task.id, token: apple.token })} onClose={() => setApple(null)} />}</H>;
}

// MARK: The page

const plainOf = (line: DailyLine) => line.text.replaceAll("**", "");
export const Bold = ({ text }: { text: string }) => <>{text.split(/\*\*(.+?)\*\*/).map((part, at) => (at % 2 ? <b key={at}>{part}</b> : part))}</>;
const DailyRow = ({ line, onIgnore }: { line: DailyLine; onIgnore: (what: Gone) => void }) => <H gap={12} pad={[10, 14]} r={11} bg={C.tile} style={{ flex: "none" }}><Circle done={line.done} size={18} onClick={() => void tell({ type: "daily.done", line: line.id, on: !line.done })} />
  <T size={14} select color={line.done ? C.muted : C.text} style={{ flex: 1, textDecoration: line.done ? "line-through" : undefined }}><Bold text={line.text} /></T>{!line.done && <HoldButton name="Ignore" action={() => onIgnore({ text: plainOf(line) })} />}</H>;
const Label = ({ name, count, top = 10 }: { name: string; count: number; top?: number }) => <T size={13} weight={600} color={C.muted} style={{ paddingTop: top, flex: "none" }}>{name}  ·  {count}</T>;
function Folded({ name, count, children, top }: { name: string; count: number; children: ComponentChildren; top: number }) {
  const [open, setOpen] = useState(false);
  return <><Press style={{ gap: 7, marginTop: top, flex: "none" }} onClick={() => setOpen(!open)}><Icon name={open ? "chevron.down" : "chevron.right"} size={10} weight={2.6} color={C.quiet} />{name}  ·  {count}</Press>{open && children}</>;
}
export function TasksView({ onSetup }: { onSetup: () => void }) {
  useModel(mac, store);
  const now = useNow(), { tasks } = mac, [filter, setFilter] = useState(""), [adding, setAdding] = useState<DOMRect | null>(null), [ignored, setIgnored] = useState<Gone | null>(null);
  useEffect(() => { if (!ignored) return; const timer = setTimeout(() => setIgnored(null), UNDO_MS); return () => clearTimeout(timer); }, [ignored]);
  if (!tasks) return <NeedsMac name="Tasks" icon="checklist" onSetup={onSetup} />;
  const find = filter.trim().toLowerCase(), has = (...texts: string[]) => !find || texts.some((text) => text.toLowerCase().includes(find)), all = tasks.items.filter((one) => has(one.title, one.note, one.source, one.threadName, ...one.parts.map((part) => part.title), store.threads.find((talk) => talk.id === one.thread)?.subject ?? "")).sort((a, b) => a.due.localeCompare(b.due));
  const current = all.filter((one) => !one.ignored), aside = current.filter((one) => one.aside && !one.completed), active = current.filter((one) => !one.completed && !one.aside), timed = active.filter((one) => !one.anytime), today = days.today(now), finished = current.filter((one) => one.completed).reverse();
  const { daily } = tasks, lines = daily.shown ? daily.lines.filter((one) => (one.done || !one.ignored) && has(plainOf(one))) : [], open = lines.filter((one) => !one.done), doneLines = lines.filter((one) => one.done), sections = [...new Set(open.map((one) => one.section))];
  const gone = [...all.filter((one) => one.ignored).map((one) => ({ at: one.ignored, what: { task: one.id, text: one.title } as Gone })), ...tasks.ignoredLines.filter((one) => has(one.text)).map((one) => ({ at: one.at, what: { text: one.text } as Gone }))].sort((a, b) => b.at.localeCompare(a.at));
  const setGone = async (what: Gone, on: boolean) => (await tell(what.task ? { type: "task.ignore", task: what.task, on } : { type: "daily.ignore", line: what.text, on })).ok;
  const ignore = async (what: Gone) => { if (await setGone(what, true)) setIgnored(what); }, putBack = async (what: Gone) => { if (await setGone(what, false)) setIgnored(null); };
  const group = (name: string, items: Task[]) => !!items.length && <><Label name={name} count={items.length} />{items.map((task) => <TaskRow key={`${name}${task.id}`} task={task} now={now} onIgnore={(what) => void ignore(what)} />)}</>;
  const { whatsApp } = tasks, due = (task: Task) => Date.parse(task.due);
  return <div class="tasks-page"><div class="strip" /><V gap={16} pad={[0, 23, 23, 23]} maxW={1000} grow w="100%" style={{ margin: "0 auto" }} size={13}>
    <H gap={12} pad={[24, 0, 0, 0]}><T size={27} weight={700}>Tasks</T><Spacer />{store.isAdmin && <PillButton name={tasks.macAlerts ? "Mac alerts on" : "Turn on Mac alerts"} icon={tasks.macAlerts ? "bell.fill" : "bell"} disabled={tasks.readOnly} onClick={() => void tell({ type: "tasks.alerts", on: !tasks.macAlerts })} />}<PillButton name="New task" icon="plus" primary disabled={tasks.readOnly} onClick={(event) => setAdding(placeOf(event))} /></H>
    {(!!tasks.items.length || !!daily.lines.length) && <SearchField label="Search tasks or customers" value={filter} onInput={setFilter} width="100%" h={36} />}{tasks.warning && <T color={ORANGE}>{tasks.warning}</T>}
    <V scroll grow gap={8} pad={[0, 9, 12, 0]}>{!active.length && !aside.length && !open.length && <V align="center" gap={9} pad={[90, 0, 24, 0]}><span class="big-round" style={{ background: fade(IRIS, 0.12), color: IRIS }}><Icon name={find ? "magnifyingglass" : "checklist"} size={26} /></span><T size={17} weight={600}>{find ? "No open matches" : "No open tasks"}</T>{!find && <T size={14} color={C.muted}>Add what you need to do. It shows here and on Today.</T>}</V>}
      {group("Overdue", timed.filter((one) => due(one) <= now))}{group("Today", timed.filter((one) => due(one) > now && days.of(one.due) === today))}{group("Any time", active.filter((one) => one.anytime))}
      {store.isAdmin && !daily.shown && !find && <Press help="Your Mac asks once to let Everwood Inbox read it" style={{ gap: 7, marginTop: 10, minHeight: 24, color: SUN, fontWeight: 600, flex: "none" }} onClick={() => void tell({ type: "daily.show", on: true })}><Icon name="sun.max.fill" size={14} />Show the 8 AM daily list here</Press>}
      {daily.shown && (!find || !!open.length) && <><H gap={8} pad={[18, 0, 0, 0]} style={{ flex: "none" }}><Icon name="sun.max.fill" size={14} color={SUN} /><T size={16} weight={600}>Daily list</T>{daily.day && <T color={C.muted}>{days.valid(daily.day) ? days.label(daily.day, { weekday: "long", month: "long", day: "numeric" }) : daily.day}</T>}<Spacer />{store.isAdmin && <Press help="Stop showing the 8 AM list here" style={{ color: C.muted }} onClick={() => void tell({ type: "daily.show", on: false })}>Hide</Press>}</H>
        {daily.problem ? <T color={ORANGE}>{daily.problem}</T> : !open.length && <T color={C.muted}>Nothing left on it.</T>}{sections.map((name) => { const part = open.filter((one) => one.section === name); return <><Label key={name} name={name} count={part.length} top={6} />{part.map((line) => <DailyRow key={line.id} line={line} onIgnore={(what) => void ignore(what)} />)}</>; })}</>}
      {group("Upcoming", timed.filter((one) => days.of(one.due) > today))}{group("Acknowledged", aside)}
      {(!!finished.length || !!doneLines.length) && <Folded name="Completed" top={14} count={finished.length + doneLines.length + tasks.hiddenDone}>{finished.map((task) => <TaskRow key={`done${task.id}`} task={task} now={now} onIgnore={(what) => void ignore(what)} />)}{doneLines.map((line) => <DailyRow key={line.id} line={line} onIgnore={() => {}} />)}{tasks.hiddenDone > 0 && <T color={C.quiet}>{tasks.hiddenDone} {store.words("older ones are on your Mac.")}</T>}</Folded>}
      {!!gone.length && <Folded name="Ignored" top={8} count={gone.length}>{gone.map(({ what }) => <H key={what.task ?? what.text} gap={12} pad={[10, 14]} r={11} bg={fade(C.tile, 0.6)} style={{ flex: "none" }}><T size={13.5} color={C.muted} lines={2} style={{ flex: 1 }}>{what.text}</T><Press style={{ color: C.accent, fontWeight: 500 }} onClick={() => void putBack(what)}>Put back</Press></H>)}</Folded>}</V>
    {ignored && <H justify="center"><H gap={10} pad={[0, 14]} h={36} r={18} bg={C.pillOn} size={13.5}><T lines={1}>Ignored “{ignored.text}”</T><Press style={{ color: C.accent, fontWeight: 600 }} onClick={() => void putBack(ignored)}>Undo</Press></H></H>}
    {whatsApp && <H gap={8} size={12}><T color={whatsApp.on && whatsApp.problem ? ORANGE : C.quiet}>{!whatsApp.on ? "WhatsApp checks are paused." : whatsApp.problem || (whatsApp.checked ? `WhatsApp checked ${days.when(whatsApp.checked, new Date(now))}.` : "WhatsApp is checked every 30 minutes, 8 AM to 7:30 PM.")}</T>{store.isAdmin && <Press style={{ color: C.muted, textDecoration: "underline" }} onClick={() => void tell({ type: "whatsapp.on", on: !whatsApp.on })}>{whatsApp.on ? "Pause" : "Resume"}</Press>}</H>}
    <T size={12} color={C.quiet}>Times are Las Vegas time.{store.isAdmin && " To also get a task on your iPhone, use its phone button to add it to Apple Reminders."}</T></V>
    {adding && <TaskEditor at={adding} onClose={() => setAdding(null)} />}</div>;
}
