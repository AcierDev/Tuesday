import { useEffect, useMemo, useState } from "preact/hooks";
import { LIMITS } from "./config.ts";
import { active, addDays, artwork, COMPANIES, crewNotes, customer, DESIGNS, dueKey, dueOn, dueText, inStage, late, matches, moving, ordersFor, pausing, resuming, SIZES, stageOf, STAGES, today, type Stage } from "./orders.ts";
import { openLink } from "./native.ts";
import { Empty, Icon, Search, Sheet, useStore } from "./ui.tsx";
import { NoOrders, OrderRow } from "./inbox.tsx";

const SEARCH_WAIT_MS = 500, WEEK = 7;

export function Orders({ onOpen }: { onOpen: (id: string) => void }) {
  const store = useStore();
  const [stage, setStage] = useState<Stage>("New"), [search, setSearch] = useState("");
  // Finished orders are only fetched when someone looks for them.
  useEffect(() => {
    const words = search.trim();
    if (!words && stage !== "Done") return;
    const timer = setTimeout(() => void store.loadDone(words), words ? SEARCH_WAIT_MS : 0);
    return () => clearTimeout(timer);
  }, [stage, search]);
  const everything = store.orders ?? [];
  const shown = useMemo(() => {
    const finished = store.done ?? [];
    if (search.trim()) {
      const ids = new Set(everything.map((one) => one.id));
      return [...everything.filter(active), ...finished.filter((one) => !ids.has(one.id))].filter((order) => matches(order, search));
    }
    return stage === "Done" ? inStage(finished, stage) : inStage(everything, stage);
  }, [store.orders, store.done, stage, search]);
  return <main class="page">
    <Search value={search} onInput={setSearch} label="Search orders" />
    {!search && <div class="segments scroll" role="tablist">{STAGES.map((one) => <button type="button" role="tab" aria-selected={one === stage} class={one === stage ? "on" : ""} onClick={() => setStage(one)}>{one}{one !== "Done" && <i>{inStage(everything, one).length}</i>}</button>)}</div>}
    {store.offline && <p class="note warn">You’re offline. Orders may be out of date.</p>}
    {!store.orders || (stage === "Done" && !search && !store.done) ? <NoOrders /> : shown.length ? <div class="list">{shown.slice(0, LIMITS.search).map((order) => <OrderRow key={order.id} order={order} onOpen={onOpen} stage={!!search} />)}</div> : <Empty title={search ? "Nothing found" : "No orders here"} />}
  </main>;
}

export function OrderSheet({ id, onClose, onThread }: { id: string; onClose: () => void; onThread: (id: string) => void }) {
  const store = useStore();
  const order = store.order(id);
  const [notes, setNotes] = useState(order?.notes ?? ""), [busy, setBusy] = useState(false);
  if (!order) return <Sheet title="Order" onClose={onClose}><p class="note">This order is no longer on the board.</p></Sheet>;
  const save = async (changes: Parameters<typeof store.change>[1]) => { setBusy(true); await store.change(order, changes); setBusy(false); };
  const now = stageOf(order), place = order.shippingDetails, crew = crewNotes(order), etsy = /https:\/\/www\.etsy\.com\/messages\/\d+/.exec(order.notes ?? "")?.[0];
  const thread = store.threads.find((one) => ordersFor(one, [order]).some((match) => match.sure));
  return <Sheet title={customer(order)} onClose={onClose}>
    <p class="copy lead">{artwork(order) || "No design yet"}{order.tags?.isVertical ? " · Vertical" : ""}</p>
    {crew.map((one) => <p class="hint" key={one}>{one}</p>)}
    <h3>Stage</h3>
    <div class="stages">{STAGES.map((one) => <button type="button" key={one} class={one === now ? "on" : ""} disabled={busy || one === now} onClick={() => void save(moving(order, one))}>{one}</button>)}</div>
    <h3>Due{dueText(order) && <span class={late(order) ? "due late" : "due"}>{dueText(order)}</span>}</h3>
    <div class="pair"><input class="field" type="date" aria-label="Due date" value={dueKey(order)} disabled={busy} onChange={(event) => { const day = event.currentTarget.value; if (day && day !== dueKey(order)) void save(dueOn(order, day)); }} />
      {active(order) && <button type="button" class="secondary" disabled={busy} onClick={() => void save(order.onHold ? resuming(order) : pausing(order))}><Icon name="pause" size={16} />{order.onHold ? "Resume" : "Pause"}</button>}</div>
    <h3>Notes</h3><textarea class="field" rows={4} aria-label="Order notes" value={notes} onInput={(event) => setNotes(event.currentTarget.value)} />
    {notes !== (order.notes ?? "") && <button type="button" class="primary wide" disabled={busy} onClick={() => void save({ notes })}>Save notes</button>}
    {place?.street1 && <><h3>Ship to</h3><p class="copy">{[place.name, place.street1, place.street2, [place.city, place.state, place.postalCode].filter(Boolean).join(" "), place.country].filter(Boolean).join("\n")}</p></>}
    {thread ? <button type="button" class="secondary wide" onClick={() => onThread(thread.id)}><Icon name="chat" size={18} />Open conversation</button>
      : etsy && <button type="button" class="secondary wide" onClick={() => openLink(etsy)}><Icon name="out" size={18} />Open on Etsy</button>}
  </Sheet>;
}

export function AddOrder({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const store = useStore();
  const [id] = useState(() => String(Date.now()));
  const [company, setCompany] = useState<keyof typeof COMPANIES>("Everwood"), [name, setName] = useState(""), [design, setDesign] = useState(""), [size, setSize] = useState("");
  const [due, setDue] = useState(""), [vertical, setVertical] = useState(false), [notes, setNotes] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const missing = [!name.trim() && "customer", !design.trim() && "design", !size.trim() && "size", !due && "due date"].filter(Boolean);
  const add = async () => {
    setBusy(true); setProblem("");
    const wrong = await store.addOrder(id, { customerName: COMPANIES[company] + name.trim(), design: design.trim(), size: size.trim(), dueDate: due, notes: notes.trim(), tags: { isVertical: vertical } });
    setBusy(false);
    if (wrong) setProblem(wrong); else onDone(id);
  };
  return <Sheet title="New order" onClose={onClose}>
    <div class="segments">{(Object.keys(COMPANIES) as (keyof typeof COMPANIES)[]).map((one) => <button type="button" class={one === company ? "on" : ""} onClick={() => setCompany(one)}>{one}</button>)}</div>
    <label class="label">Customer<input class="field" value={name} onInput={(event) => setName(event.currentTarget.value)} autocapitalize="words" /></label>
    <label class="label">Design<input class="field" list="designs" value={design} onInput={(event) => setDesign(event.currentTarget.value)} /></label>
    <label class="label">Size<input class="field" list="sizes" value={size} onInput={(event) => setSize(event.currentTarget.value)} /></label>
    <datalist id="designs">{DESIGNS.map((one) => <option value={one} />)}</datalist><datalist id="sizes">{SIZES.map((one) => <option value={one} />)}</datalist>
    <label class="label">Due date<input class="field" type="date" min={today()} value={due} onInput={(event) => setDue(event.currentTarget.value)} /></label>
    <div class="quick">{[1, 2, 3].map((weeks) => <button type="button" onClick={() => setDue(addDays(today(), weeks * WEEK))}>{weeks} wk</button>)}
      <button type="button" class={vertical ? "on" : ""} aria-pressed={vertical} onClick={() => setVertical(!vertical)}>Vertical</button></div>
    <label class="label">Notes<textarea class="field" rows={3} value={notes} onInput={(event) => setNotes(event.currentTarget.value)} /></label>
    {problem && <p class="hint">{problem}</p>}
    <button type="button" class="primary wide" disabled={busy || !!missing.length} onClick={() => void add()}>{busy ? "Adding…" : missing.length ? `Add ${missing.join(", ")}` : "Add order"}</button>
  </Sheet>;
}
