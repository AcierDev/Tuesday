// New order and Edit order (OrderForm.swift).
import { useMemo, useReducer, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { board } from "./board.ts";
import { days } from "./days.ts";
import { Button, C, Confirm, Field, H, HRule, openMenu, Segments, Sheet, Spacer, Symbol as Icon, T, Toggle, V, white } from "./kit.tsx";
import { ordersScreen, type OrderDraft } from "./nav.ts";
import { clean, COMPANIES, company as companyOf, DESIGNS, dueKey, dueOn, SIZES, type Changes, type Company, type Order } from "./orders.ts";

const LIMIT = { country: 2, address: 500, suggestions: 5 }, SIZE = { w: 560, closed: 480, open: 680 }, WEEKS = [1, 2, 3];
const ADDRESS = [["name", "Recipient"], ["company", "Company"], ["street1", "Address"], ["street2", "Unit"], ["street3", "Address line 3"], ["city", "City"], ["state", "State"], ["postalCode", "ZIP code"], ["country", "Country code"], ["phone", "Phone"], ["buyer_email", "Email"]] as const;
const ETSY = [["receiptId", "Etsy receipt"], ["transactionId", "Etsy item"], ["quantityIndex", "Etsy unit"]] as const;
type Words = Record<string, string>;
type Entry = { company: Company; name: string; size: string; design: string; vertical: boolean; due: string; address: Words; etsy: Words };

const blank = (keys: readonly (readonly [string, string])[]) => Object.fromEntries(keys.map(([key]) => [key, ""]));
const empty = (): Entry => ({ company: "Everwood", name: "", size: "", design: "", vertical: false, due: "", address: blank(ADDRESS), etsy: { ...blank(ETSY), quantityIndex: "1" } });
function entryOf(order?: Partial<Order>): Entry {
  if (!order) return empty();
  const words = (group: unknown, keys: readonly (readonly [string, string])[]) => Object.fromEntries(keys.map(([key]) => { const value = (group as Changes | undefined)?.[key]; return [key, typeof value === "string" ? value : typeof value === "number" ? String(Math.trunc(value)) : ""]; }));
  const whole = order as Order, company = companyOf(whole), etsy = words(order.etsyOrder, ETSY);
  return { company, name: (order.customerName ?? "").slice(COMPANIES[company].length), size: order.size ?? "", design: order.design ?? "", vertical: order.tags?.isVertical === true, due: days.valid(dueKey(whole)) ? dueKey(whole) : "", address: words(order.shippingDetails, ADDRESS), etsy: { ...etsy, quantityIndex: etsy.quantityIndex || "1" } };
}
function fieldsOf(entry: Entry): Changes {
  const fields: Changes = { customerName: COMPANIES[entry.company] + entry.name.trim(), size: entry.size, design: entry.design, vertical: entry.vertical };
  if (entry.due) fields.dueDate = entry.due;
  for (const [key, value] of Object.entries(entry.address)) fields[`shippingDetails.${key}`] = value.trim();
  for (const [key, value] of Object.entries(entry.etsy)) {
    const text = value.trim();
    if (key !== "quantityIndex") fields[`etsyOrder.${key}`] = text; else if (text && Number.isFinite(Number(text))) fields[`etsyOrder.${key}`] = Number(text);
  }
  return fields;
}
/** Only what the person changed in this window. */
function changesOf(start: Changes, entry: Entry, order?: Order): Changes {
  const changed: Changes = {};
  for (const [key, value] of Object.entries(fieldsOf(entry))) {
    if (start[key] === value) continue;
    const [group, inside] = key.split(".");
    if (key === "vertical") changed.tags = { isVertical: value }; else if (inside) changed[group] = { ...(changed[group] as Changes | undefined), [inside]: value }; else changed[key] = value;
  }
  return order && typeof changed.dueDate === "string" ? { ...changed, ...dueOn(order, changed.dueDate) } : changed;
}
/** Today to the end of next month, as on the website. An order keeps a date outside that. */
function datesFor(saved: string) {
  const today = days.today(), NEXT = 32, month = (day: string) => days.shift(`${day.slice(0, 7)}-01`, NEXT).slice(0, 7), last = days.shift(`${month(`${month(today)}-01`)}-01`, -1);
  return { min: saved && saved < today ? saved : today, max: saved > last ? saved : last };
}

const Labeled = ({ label, children, style }: { label: string; children: ComponentChildren; style?: preact.JSX.CSSProperties }) => <V gap={5} grow={!style} style={style}><T size={13} weight={600} color={C.muted}>{label}</T>{children}</V>;
/** A box to type in, with every choice behind its arrow and the closest ones under it while typing. */
export function ChoiceField({ label, value, options, onInput, close = true }: { label: string; value: string; options: string[]; onInput: (value: string) => void; close?: boolean }) {
  const typed = value.trim().toLowerCase(), near = !close || !typed || options.some((one) => one.toLowerCase() === typed) ? [] : options.filter((one) => one.toLowerCase().includes(typed)).slice(0, LIMIT.suggestions);
  return <V gap={5}><H gap={4}><Field label={label} placeholder="Choose or type" value={value} onInput={onInput} /><button type="button" class="of-arrow" aria-label="Show choices" onClick={(event) => openMenu(event, options.map((one) => ({ name: one, onClick: () => onInput(one) })))}><Icon name="chevron.down" size={12} /></button></H>
    {near.map((one) => <button type="button" key={one} class="of-near" onClick={() => onInput(one)}>{one}</button>)}</V>;
}
function DayField({ value, onInput, min, max }: { value: string; onInput: (day: string) => void; min: string; max: string }) {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  // A half-typed day reads as nothing, so the last whole one stays until the next, and comes back when the box is left.
  return <span onFocusOut={() => { if (value < min || value > max) onInput(value < min ? min : max); redraw(0); }}><Field type="date" label="Due date" width={132} value={value} min={min} maxDay={max} onInput={(day) => { if (day) onInput(day); }} /></span>;
}

export function OrderForm({ draft, onClose }: { draft: OrderDraft; onClose: () => void }) {
  const { order } = draft, [id] = useState(() => order?.id ?? String(Date.now())), start = useMemo(() => fieldsOf(entryOf(order)), []), dates = useMemo(() => datesFor(order ? entryOf(order).due : ""), []);
  const [entry, setEntry] = useState(() => entryOf(order ?? draft.start)), [showAddress, setShowAddress] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [leaving, setLeaving] = useState(false);
  /** They pressed Add with something missing. The list of what is left then shrinks as they fill it in. */
  const [asked, setAsked] = useState(false), set = (change: Partial<Entry>) => setEntry((now) => ({ ...now, ...change }));
  const changes = changesOf(start, entry, order), untouched = !Object.keys(changes).length, thirdLine = useMemo(() => !!entryOf(order ?? draft.start).address.street3, []);
  const missing = [!entry.name.trim() && "customer", !clean(entry.size) && "size", !clean(entry.design) && "design", !entry.due && "due date"].filter((one): one is string => !!one);
  const said = asked && missing.length ? `Add the ${new Intl.ListFormat("en-US", { type: "conjunction" }).format(missing)}.` : problem;
  const save = async () => {
    if (missing.length) return setAsked(true);
    const fields = { ...changes };
    if (fields.size !== undefined) fields.size = clean(entry.size);
    if (fields.design !== undefined) fields.design = clean(entry.design);
    if (!Object.keys(fields).length) return onClose();
    if (!order) fields.tags ??= { isVertical: entry.vertical };
    setBusy(true); setProblem("");
    const failed = order ? await board.save(order, fields) : await board.add(id, fields);
    setBusy(false);
    if (!failed) return onClose();
    setProblem(failed);
    if (board.notice) { board.notice = ""; board.changed(); }
  };
  const box = (group: "address" | "etsy", key: string, label: string) => <Labeled key={key} label={label}><Field label={label} value={entry[group][key]} onInput={(text) => set({ [group]: { ...entry[group], [key]: key === "country" ? text.toUpperCase().slice(0, LIMIT.country) : text.slice(0, LIMIT.address) } })} /></Labeled>;
  return <Sheet stay label={order ? "Edit order" : "New order"} w={SIZE.w} h={showAddress ? SIZE.open : SIZE.closed} onClose={onClose}>
    <H pad={[20, 22, 14, 22]}><T size={20} weight={700}>{order ? "Edit order" : "New order"}</T><Spacer />{order && <Button onClick={() => { onClose(); ordersScreen.set({ labels: order }); }}><span class="iconed"><Icon name="barcode" size={13} />Shipping labels</span></Button>}</H>
    <V grow scroll gap={15} pad={[0, 22, 16, 22]} size={14} class="of-body"><span><Segments options={(Object.keys(COMPANIES) as Company[]).map((one) => ({ value: one, name: one }))} selected={entry.company} pick={(company) => set({ company })} /></span>
      <Labeled label="Customer" style={{ flex: "none" }}><Field label="Customer name" focus value={entry.name} onInput={(name) => set({ name })} /></Labeled>
      <H gap={14} align="start"><Labeled label="Design"><ChoiceField label="Design" value={entry.design} options={DESIGNS} onInput={(design) => set({ design })} /></Labeled><Labeled label="Size" style={{ width: 170, flex: "none" }}><ChoiceField label="Size" value={entry.size} options={SIZES} onInput={(size) => set({ size })} /></Labeled></H>
      <H gap={14} align="end"><Labeled label="Due date"><H gap={8}>{entry.due ? <DayField value={entry.due} min={dates.min} max={dates.max} onInput={(due) => set({ due })} /> : <Button onClick={() => set({ due: days.today() })}>Choose a date</Button>}
        {WEEKS.map((weeks) => <Button key={weeks} help={`${weeks} week${weeks === 1 ? "" : "s"} from today`} onClick={() => set({ due: days.shift(days.today(), weeks * 7) })}>{weeks} wk</Button>)}</H></Labeled><span class="of-toggle"><Toggle on={entry.vertical} onChange={(vertical) => set({ vertical })}>Vertical</Toggle></span></H>
      {order?.notes && <Labeled label="Notes" style={{ flex: "none" }}><T size={13.5} select style={{ padding: 10, borderRadius: 8, background: white(0.05), whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{order.notes}</T></Labeled>}
      <V><button type="button" class="of-fold" aria-expanded={showAddress} onClick={() => setShowAddress(!showAddress)}><Icon name="chevron.right" size={11} weight={2.6} style={{ transform: showAddress ? "rotate(90deg)" : "none" }} />Shipping address and Etsy details</button>
        {showAddress && <div class="of-grid">{ADDRESS.filter(([key]) => key !== "street3" || thirdLine).map(([key, label]) => box("address", key, label))}{ETSY.map(([key, label]) => box("etsy", key, label))}</div>}</V></V>
    <HRule /><H gap={12} h={58} pad={[0, 22]} style={{ flex: "none" }}>{said && <T size={13} color={C.amber} lines={2}>{said}</T>}<Spacer />
      {!order && <Button disabled={busy || untouched} onClick={() => { setEntry(empty()); setProblem(""); setAsked(false); }}>Reset</Button>}<Button cancel disabled={busy} onClick={() => (untouched ? onClose() : setLeaving(true))}>Cancel</Button><Button main disabled={busy} onClick={() => void save()}>{order ? "Save" : "Add order"}</Button></H>
    {leaving && <Confirm title="Discard your changes?" action="Discard" danger onYes={onClose} onClose={() => setLeaving(false)} />}</Sheet>;
}
