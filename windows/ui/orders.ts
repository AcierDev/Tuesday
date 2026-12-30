// Orders follow the same rules as the website and the Mac app (Orders.swift).
import { days } from "./days.ts";
import { DESIGNS as SETUPS, inches } from "./shop.ts";
import { STATES } from "./states.ts";

/** An order as the server sent it. It keeps every field, even ones this app doesn't use. */
export type Order = {
  id: string; customerName?: string; dueDate?: string; design?: string; size?: string; status?: string; notes?: string;
  prevStatus?: string | null; onHold?: boolean; isWip?: boolean; index?: number; createdAt?: number; completedAt?: number | null; deletedAt?: number;
  dueDatePauseOffsetDays?: number | null; etsyOrder?: { receiptId?: string }; tags?: { hasCustomerMessage?: boolean; isVertical?: boolean };
  /** Missing for orders that never came in through the Etsy import. */
  etsyImportReview?: boolean;
  shippingDetails?: { name?: string; street1?: string; street2?: string; city?: string; state?: string; postalCode?: string; country?: string; phone?: string; email?: string };
  deleted?: boolean; visible?: boolean;
};
export type Changes = Record<string, unknown>;
export const ORDER_FIELDS = "customerName,dueDate,design,size,status,prevStatus,notes,etsyOrder,onHold,dueDatePauseOffsetDays,isWip,tags,etsyImportReview,index,createdAt,completedAt,shippingDetails,deleted,visible";
export const STAGES = ["New", "On Deck", "Packaging", "At The Door", "Done"] as const;
export type Stage = (typeof STAGES)[number];
export const stageShort = (stage: Stage) => (stage === "Packaging" ? "Pack" : stage === "At The Door" ? "Door" : stage);

export const MINI = "14 x 7";
/** 24 x 12 and larger ship in two boxes. */
export const TWO_BOX_AREA = 24 * 12;
export const SIZES = ["14 x 7", "16 x 6", "16 x 10", "20 x 10", "24 x 10", "20 x 12", "24 x 12", "28 x 12", "28 x 16", "32 x 16", "36 x 16", "40 x 16"];
export const DESIGNS = ["Coastal Dream", "Striped Coastal Dream", "Tidal", "Oceanic Harmony", "Striped Oceanic Harmony", "Timberline", "Striped Timberline",
  "Amber", "Sapphire", "Winter", "Forest", "Autumn", "Elemental", "Abyss", "Spectrum", "Aloe", "Mirage", "Amethyst", "Brisket", "Nevada", "Mint"];
export const MAX_CUSTOM = 40;
export function panel(size: string): { width: number; height: number } | null {
  const found = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i.exec(size);
  return found && +found[1] > 0 && +found[2] > 0 ? { width: +found[1], height: +found[2] } : null;
}
/** A typed size or design, tidied. Empty when it can't be used. */
export function clean(typed: string) {
  const value = typed.split(/\s+/).filter(Boolean).join(" ");
  return value.length <= MAX_CUSTOM && /[A-Za-z0-9]/.test(value) ? value : "";
}

export const COMPANIES = { Everwood: "", WoodForm: "[WF] ", Sheppit: "[SH] " } as const;
export type Company = keyof typeof COMPANIES;
export const company = (order: Order): Company => ((order.customerName ?? "").startsWith("[WF] ") ? "WoodForm" : (order.customerName ?? "").startsWith("[SH] ") ? "Sheppit" : "Everwood");

export const TYPES = ["All", "Geometric", "Striped", "Mini", "Shepit", "Custom"] as const;
export type OrderType = (typeof TYPES)[number];
export function typeIncludes(type: OrderType, order: Order): boolean {
  const design = order.design ?? "", size = order.size ?? "", mini = size === MINI, inch = size.includes('"'), known = DESIGNS.includes(design);
  switch (type) {
    case "All": return true;
    case "Mini": return mini;
    case "Shepit": return inch;
    case "Striped": return design.startsWith("Striped") && !mini;
    case "Geometric": return known && !design.startsWith("Striped") && !mini && !inch;
    case "Custom": return !mini && !inch && (!known || !panel(size));
  }
}
/** What the red number counts, which is a little wider than what the type shows. */
function typeCounts(type: OrderType, order: Order) {
  const design = order.design ?? "", size = order.size ?? "", mini = size === MINI;
  if (type === "Geometric") return !design.startsWith("Striped") && !mini;
  if (type === "Custom") return !mini && !size.includes('"') && !(DESIGNS.includes(design) && SIZES.includes(size));
  return typeIncludes(type, order);
}
const BADGE_WINDOW = 3;
/** The red badge on a type: everything not packed yet, plus anything due within three days either way. */
export const badge = (orders: Order[], type: OrderType) => orders.filter((order) => typeCounts(type, order)
  && (["New", "On Deck"].includes(stageOf(order) ?? "") || Math.abs(daysLeft(order) ?? Infinity) <= BADGE_WINDOW)).length;

// MARK: One order

export const stageOf = (order: Order): Stage | null => (order.status === "Wip" ? "On Deck" : STAGES.find((stage) => stage === order.status) ?? null);
export const active = (order: Order) => !["Done", "Hidden"].includes(order.status ?? "");
/** Work in progress is a mark on the order. Older orders carried it as a status. */
export const working = (order: Order) => active(order) && (order.isWip === true || order.status === "Wip");
/** The name without its company prefix or the crew instructions in parentheses. */
export const customer = (order: Order) => (order.customerName ?? "").replace(/^\[(EW|WF|SH)\]\s*/, "").replace(/\s*\([^)]*\)/g, "").trim();
/** The instructions in parentheses, such as "1/2" or "vertical". */
export const crewNotes = (order: Order) => [...(order.customerName ?? "").matchAll(/\(([^)]*)\)/g)].map((found) => found[1].trim()).filter(Boolean);
export const artwork = (order: Order) => [order.design, order.size].filter(Boolean).join(" · ");
/** As on the dashboard, older forms could save false alongside a manual vertical tag. */
export const hangsVertical = (order: Order) => order.tags?.isVertical === true || crewNotes(order).some((note) => note.toLowerCase() === "vertical");
export const dueKey = (order: Order) => /^\d{4}-\d{2}-\d{2}/.exec(order.dueDate ?? "")?.[0] ?? "";
export const dueLabel = (order: Order) => { const day = dueKey(order); return days.valid(day) ? days.label(day) : ""; };
export const daysLeft = (order: Order, today = days.today()) => (dueKey(order) ? days.between(today, dueKey(order)) : null);
export const late = (order: Order, today = days.today()) => active(order) && !order.onHold && dueKey(order) !== "" && dueKey(order) < today;
export const receipt = (order: Order) => order.etsyOrder?.receiptId ?? "";
export const showsOnBoard = (order: Order) => !order.deleted && order.visible !== false && order.status !== "Hidden";
export const deletedOn = (order: Order) => order.deletedAt ?? order.completedAt ?? order.createdAt ?? null;

const KIT_NAME = /\btouch[\t \p{Pd}]*up[\t ]+(?:kits?|paint)\b/iu, KIT_NOTES = /^[\t ]*touch[\t \p{Pd}]*up[\t ]+(?:kit|paint)\b[\t ]*(?=$|[:(\p{Pd}])/imu;
const OLD_KIT = /\btouch[\t \p{Pd}]*ups?[\t ]*(?:\([^()]+\))?[\t ]*$/iu, NUMBERED_KIT = /\btouch[\t \p{Pd}]*ups?[\t ]+(?:of[\t ]+)?#\d+(?:[\t ]+#\d+)*[\t ]*\)?$/iu;
/** A paint kit for repairs, told apart the way the website does. */
export function isTouchUpKit(order: Order) {
  const name = order.customerName ?? "", notes = order.notes ?? "";
  if (!/touch/i.test(name) && !/touch/i.test(notes)) return false;
  if (KIT_NAME.test(name) || KIT_NOTES.test(notes)) return true;
  if (/\bhardware\b/i.test(name)) return false;
  return OLD_KIT.test(name) || (/^1\s*[×x]\s*1$/i.test(order.size ?? "") && NUMBERED_KIT.test(name));
}
/** Two letters for the destination, such as "NV". */
export function stateCode(order: Order) {
  const state = (order.shippingDetails?.state ?? "").normalize("NFD").replace(/\p{M}/gu, "").replaceAll(".", "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(state) ? state : STATES[state] ?? "";
}
const LINK_LENGTH = 40;
/** Text cut into words and links, with short names in place of long web addresses. */
export function linked(text: string): { text: string; url?: string }[] {
  const parts: { text: string; url?: string }[] = [];
  let done = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g)) {
    if (!URL.canParse(match[0])) continue;
    const url = new URL(match[0]), host = url.host.replace("www.", ""), address = host + (url.pathname === "/" ? "" : url.pathname);
    if (match.index > done) parts.push({ text: text.slice(done, match.index) });
    parts.push({ url: url.href, text: host === "etsy.com" && url.pathname.startsWith("/messages/") ? "Etsy conversation" : address.length > LINK_LENGTH ? `${address.slice(0, LINK_LENGTH)}…` : address });
    done = match.index + match[0].length;
  }
  if (done < text.length) parts.push({ text: text.slice(done) });
  return parts;
}
/** The notes with tidy spacing. */
export const tidyNotes = (order: Order) => linked((order.notes ?? "").replaceAll("\r\n", "\n").replace(/\n[ \t]*(\n[ \t]*)+/g, "\n\n").trim());

export function matches(order: Order, search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [order.customerName, order.design, order.size, order.notes, order.id, order.status, receipt(order), dueLabel(order),
    order.shippingDetails?.name, order.shippingDetails?.city, order.shippingDetails?.state].filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

// MARK: How an order reads beside a conversation

export const messageDesign = (order: Order) => (isTouchUpKit(order) ? "Touch-up kit" : order.design || "Design not listed");
export const catalogPhoto = (order: Order) => (isTouchUpKit(order) ? "" : SETUPS[order.design ?? ""]?.photo ?? "");
/** Standard listing sizes are grids. A custom size stays word for word. */
export function messageSpecs(order: Order) {
  if (isTouchUpKit(order)) return order.design ?? "";
  const raw = (order.size ?? "").trim(), grid = panel(raw.replaceAll('"', "")), side = inches(raw);
  const axis = grid && grid.width === grid.height ? "Square" : hangsVertical(order) ? "Vertical"
    : order.tags?.isVertical === false || crewNotes(order).some((note) => note.toLowerCase() === "horizontal") ? "Horizontal" : "Orientation unknown";
  let label = raw || "Size unknown";
  if (grid && side && grid.width < 10_000 && grid.height < 10_000 && (raw.includes('"') || SIZES.includes(raw) || raw === "32 x 12")) {
    const long = raw === MINI ? 36 : Math.max(side.width, side.height), short = raw === MINI ? 18 : Math.min(side.width, side.height);
    label = axis === "Vertical" ? `${short}″ × ${long}″` : `${long}″ × ${short}″`;
  }
  return `${label} · ${axis}`;
}

// MARK: Lists

/** The latest due date first, so the most urgent work is at the bottom. Paused On Deck orders wait below it, and finished orders still on their way come first. */
export function inStage(orders: Order[], stage: Stage, moving: Set<string> = new Set()) {
  const paused = (order: Order) => stage === "On Deck" && !!order.onHold, way = (order: Order) => stage === "Done" && moving.has(order.id);
  return orders.filter((order) => stageOf(order) === stage).sort((a, b) => Number(paused(a)) - Number(paused(b)) || Number(way(b)) - Number(way(a))
    || (dueKey(a) === dueKey(b) ? (a.index ?? 0) - (b.index ?? 0) : dueKey(a) > dueKey(b) ? -1 : 1));
}
/** Orders whose whole name also appears in another order's name. */
export function sharedNames(orders: Order[]) {
  const names = orders.map((order) => [order.id, order.customerName ?? ""] as const).filter(([, name]) => name);
  return new Set(names.filter(([id, name]) => names.some(([other, text]) => other !== id && text.includes(name))).map(([id]) => id));
}
export function dueOrders(orders: Order[], today = days.today()) {
  const open = orders.filter((order) => active(order) && !order.onHold && dueKey(order))
    .sort((a, b) => (dueKey(a) === dueKey(b) ? (a.id < b.id ? -1 : 1) : dueKey(a) < dueKey(b) ? -1 : 1));
  const overdue = open.filter((order) => dueKey(order) < today), now = open.filter((order) => dueKey(order) === today);
  return { overdue, today: now, all: [...overdue, ...now] };
}
/** Boxes for the orders due in the next few weeks, smallest size first. Large pieces take two boxes. */
export function boxesDue(orders: Order[], weeks: number, today = days.today()) {
  const end = days.shift(today, weeks * 7), area = (size: string) => { const found = panel(size); return found ? found.width * found.height : 0; };
  const due = orders.filter((order) => !order.deleted && order.visible !== false && !["Done", "Packaging", "Hidden"].includes(order.status ?? "") && dueKey(order) >= today && dueKey(order) <= end);
  return [...SIZES].sort((a, b) => area(a) - area(b)).flatMap((size) => {
    const count = due.filter((order) => order.size === size).length;
    return count ? [{ size, boxes: count * (area(size) >= TWO_BOX_AREA ? 2 : 1) }] : [];
  });
}
/** Days overdue, added up across open orders that aren't paused. */
export const timeDebt = (orders: Order[], today = days.today()) => orders.reduce((sum, order) => sum + (active(order) && !order.onHold ? Math.max(0, -(daysLeft(order, today) ?? 0)) : 0), 0);
const BACKLOG_ROUNDING = 100;
export function backlogSquares(orders: Order[]) {
  const total = orders.reduce((sum, order) => { const size = panel(order.size ?? ""); return !order.onHold && size && ["New", "On Deck"].includes(stageOf(order) ?? "") ? sum + size.width * size.height : sum; }, 0);
  return Math.round(total / BACKLOG_ROUNDING) * BACKLOG_ROUNDING;
}

/** How much glue-up the shop does on a working day, with recent days counting double. */
export const PACE = { lookback: 30, recentDays: 15, recentWeight: 2, olderWeight: 1 };
export type PaceDay = { date: string; value: number };
export function averagePace(list: PaceDay[], today: string) {
  const whole = list.filter((day) => day.date < today).slice(-PACE.lookback);
  let sum = 0, weights = 0;
  for (const [part, weight] of [[whole.slice(-PACE.recentDays), PACE.recentWeight], [whole.slice(0, -PACE.recentDays), PACE.olderWeight]] as const) {
    const worked = part.filter((day) => day.value > 0);
    if (!worked.length) continue;
    sum += worked.reduce((all, day) => all + day.value, 0) / worked.length * weight;
    weights += weight;
  }
  return weights ? sum / weights : 0;
}

// MARK: Parcels

export type Parcel = { tracking_code?: string | null; status?: string | null; carrier?: string | null; est_delivery_date?: string | null; public_url?: string | null };
/** One status for every box in an order: any problem wins, and delivered needs them all. */
export function parcelStatus(parcels: Parcel[]) {
  const all = parcels.map((one) => one.status?.toLowerCase() ?? "").filter(Boolean);
  if (!all.length) return null;
  for (const problem of ["return_to_sender", "failure", "error", "cancelled"]) if (all.includes(problem)) return problem;
  if (all.every((one) => one === "delivered")) return "delivered";
  for (const moving of ["out_for_delivery", "in_transit", "available_for_pickup"]) if (all.includes(moving)) return moving;
  if (all.includes("delivered")) return "in_transit";
  return all.includes("pre_transit") ? "pre_transit" : "unknown";
}
/** Any box on its way counts. */
export const parcelMoving = (parcels: Parcel[]) => parcels.some((one) => ["in_transit", "out_for_delivery"].includes(one.status?.toLowerCase() ?? ""));
const PARCEL_LABELS: Record<string, string> = { delivered: "Delivered", out_for_delivery: "Out for delivery", in_transit: "In transit", available_for_pickup: "Ready for pickup",
  pre_transit: "Label created", return_to_sender: "Returning to sender", failure: "Shipping problem", error: "Shipping problem", cancelled: "Shipping problem" };
export const parcelLabel = (status?: string | null) => PARCEL_LABELS[status ?? ""] ?? "No scans yet";

// MARK: Changes

export function moving(order: Order, stage: Stage, now = Date.now()): Changes {
  return { status: stage, prevStatus: null, ...(stage === "Done" ? { completedAt: now, ...(order.onHold ? resuming(order) : {}) } : {}) };
}
/** Keeps the days left where they are until the order is resumed. A new order waits in On Deck. */
export function pausing(order: Order, today = days.today()): Changes {
  const stage = stageOf(order);
  return { onHold: true, dueDate: dueKey(order) || order.dueDate || "", dueDatePauseOffsetDays: daysLeft(order, today),
    ...(stage === "New" || stage === "On Deck" ? { status: "On Deck", prevStatus: null } : {}), ...(order.status === "Wip" ? { isWip: true } : {}) };
}
export const resuming = (order: Order): Changes => ({ onHold: false, dueDate: dueKey(order) || order.dueDate || "", dueDatePauseOffsetDays: null });
export const dueOn = (order: Order, day: string, today = days.today()): Changes => ({ dueDate: day, ...(order.onHold ? { dueDatePauseOffsetDays: days.between(today, day) } : {}) });
export const markingWorking = (order: Order, on: boolean): Changes => ({ status: order.status === "Wip" ? "On Deck" : order.status ?? "New", isWip: on });
/** The fields that put a move, pause or deletion back. */
export function position(order: Order): Changes {
  const raw = order as Changes, fields: Changes = { deleted: false };
  for (const key of ["status", "prevStatus", "completedAt", "onHold", "dueDate", "dueDatePauseOffsetDays", "isWip"]) fields[key] = raw[key] ?? null;
  return { ...fields, isWip: raw.isWip ?? false, onHold: raw.onHold ?? false };
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Changes, y = b as Changes, keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((key) => key in y && same(x[key], y[key]));
};
/** The server adds these to what it has, so only the edited keys are sent. */
const GROUPS = ["shippingDetails", "etsyOrder"];
/** What a change sends: only the fields that differ, with the values this app last saw, so nobody's edit is overwritten. */
export function patchFor(order: Order, changes: Changes) {
  const updates: Changes = {}, expected: Changes = {};
  for (const [field, value] of Object.entries(changes)) {
    const before = (order as Changes)[field] ?? null, whole = { ...(before as object | null), ...(value as object | null) };
    if (GROUPS.includes(field) && same(whole, before ?? {})) continue;
    const next = field === "tags" ? whole : value;
    // The site always shows a paused date as today plus its offset, so save the date with the pause.
    const pause = field === "dueDate" && "onHold" in changes && changes.onHold !== !!order.onHold;
    if (same(next, before) && !pause) continue;
    if (field === "completedAt" && next === null) continue;
    updates[field] = next;
    if (field !== "completedAt") expected[field] = before;
  }
  return { id: order.id, updates, expected };
}
/** How the order looks once a patch is saved. */
export function applied(order: Order, updates: Changes): Order {
  const next: Changes = { ...order };
  for (const [field, value] of Object.entries(updates)) next[field] = GROUPS.includes(field) ? { ...((order as Changes)[field] as object | null), ...(value as object) } : value;
  return next as Order;
}

// MARK: Which orders belong to a conversation

export type Match = { order: Order; /** True for a matching receipt or conversation link. A shared name alone is only a suggestion. */ verified: boolean };
/** What the matching needs to know about a conversation. */
export type Talk = { id: string; name: string; link: string; receipt: string; summary: string; notice?: boolean };
/** The conversation written in the order's notes. */
export const conversationOf = (order: Order) => (order.notes ?? "").match(CONVERSATION)?.[0] ?? "";
const CONVERSATION = /https:\/\/www\.etsy\.com\/messages\/[0-9]+/g;
const nameKey = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Matches visible rows without searching every order note for each redraw. */
export class MatchIndex {
  private byReceipt = new Map<string, Order[]>();
  private byLink = new Map<string, Order[]>();
  private byName = new Map<string, Order[]>();
  constructor(orders: Order[] = []) {
    const add = (map: Map<string, Order[]>, key: string, order: Order) => { const list = map.get(key); if (list) list.push(order); else map.set(key, [order]); };
    for (const order of orders) {
      if (!showsOnBoard(order)) continue;
      if (receipt(order)) add(this.byReceipt, receipt(order), order);
      add(this.byName, nameKey(customer(order)), order);
      for (const [link] of (order.notes ?? "").matchAll(CONVERSATION)) add(this.byLink, link, order);
    }
  }
  matches(talk: Talk, namesakes = false): Match[] {
    const seen = new Set<string>(), fresh = (order: Order) => !seen.has(order.id) && !!seen.add(order.id);
    const found: Match[] = [...(this.byReceipt.get(talk.receipt) ?? []), ...(this.byLink.get(talk.link) ?? [])].filter(fresh).map((order) => ({ order, verified: true }));
    if ((!found.length || namesakes) && talk.name.split(" ").filter(Boolean).length > 1) {
      for (const order of (this.byName.get(nameKey(talk.name)) ?? []).filter(fresh)) found.push({ order, verified: !!talk.notice && !!order.design && talk.summary.toLowerCase().includes(order.design.toLowerCase()) });
    }
    return found;
  }
}
export const newestFirst = (list: Match[]) => [...list].sort((a, b) => (b.order.completedAt ?? 0) - (a.order.completedAt ?? 0));
