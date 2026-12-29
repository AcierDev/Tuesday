// Orders follow the same rules as the website and the Mac app.
import { SHOP_ZONE } from "./config.ts";

export type Order = {
  id: string; customerName?: string; dueDate?: string; design?: string; size?: string; status?: string; notes?: string;
  prevStatus?: string | null; onHold?: boolean; isWip?: boolean; index?: number; createdAt?: number; completedAt?: number;
  dueDatePauseOffsetDays?: number | null; etsyOrder?: { receiptId?: string }; tags?: { hasCustomerMessage?: boolean; isVertical?: boolean };
  shippingDetails?: { name?: string; street1?: string; street2?: string; city?: string; state?: string; postalCode?: string; country?: string };
  deleted?: boolean; visible?: boolean;
};
export type Changes = Record<string, unknown>;
export const ORDER_FIELDS = "customerName,dueDate,design,size,status,prevStatus,notes,etsyOrder,onHold,dueDatePauseOffsetDays,isWip,tags,etsyImportReview,index,createdAt,completedAt,shippingDetails,deleted,visible";
export const STAGES = ["New", "On Deck", "Packaging", "At The Door", "Done"] as const;
export type Stage = (typeof STAGES)[number];
export const SIZES = ["14 x 7", "16 x 6", "16 x 10", "20 x 10", "24 x 10", "20 x 12", "24 x 12", "28 x 12", "28 x 16", "32 x 16", "36 x 16", "40 x 16"];
export const DESIGNS = ["Coastal Dream", "Striped Coastal Dream", "Tidal", "Oceanic Harmony", "Striped Oceanic Harmony", "Timberline", "Striped Timberline",
  "Amber", "Sapphire", "Winter", "Forest", "Autumn", "Elemental", "Abyss", "Spectrum", "Aloe", "Mirage", "Amethyst", "Brisket", "Nevada", "Mint"];

export const COMPANIES = { Everwood: "", WoodForm: "[WF] ", Sheppit: "[SH] " } as const;

const DAY_MS = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}/;
const zoned = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
export const today = (now = new Date()) => zoned.format(now);
export const dueKey = (order: Order) => DAY.exec(order.dueDate ?? "")?.[0] ?? "";
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
export function dayLabel(day: string) {
  return day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "";
}
export function dueText(order: Order, now = today()) {
  const due = dueKey(order);
  if (!due) return "";
  if (order.onHold) return "Paused";
  if (order.status === "Done") return dayLabel(due);
  const left = daysBetween(now, due);
  if (left === 0) return "Today";
  if (left === 1) return "Tomorrow";
  return left < 0 ? `${-left}d late` : dayLabel(due);
}
export const stageOf = (order: Order): Stage | null => (order.status === "Wip" ? "On Deck" : STAGES.find((stage) => stage === order.status) ?? null);
export const customer = (order: Order) => (order.customerName ?? "").replace(/^\[(EW|WF|SH)\]\s*/, "").replace(/\s*\([^)]*\)/g, "").trim() || "No name";
export const crewNotes = (order: Order) => [...(order.customerName ?? "").matchAll(/\(([^)]*)\)/g)].map((found) => found[1].trim()).filter(Boolean);
export const artwork = (order: Order) => [order.design, order.size].filter(Boolean).join(" · ");
export const active = (order: Order) => !["Done", "Hidden"].includes(order.status ?? "") && !order.deleted && order.visible !== false;
export const working = (order: Order) => active(order) && (order.isWip === true || order.status === "Wip");
export const late = (order: Order, now = today()) => active(order) && !order.onHold && dueKey(order) !== "" && dueKey(order) < now;

/** Soonest first, with paused On Deck orders last. */
export function inStage(orders: Order[], stage: Stage) {
  return orders.filter((order) => stageOf(order) === stage && !order.deleted && order.visible !== false).sort((a, b) => {
    if (stage === "Done") return (b.completedAt ?? 0) - (a.completedAt ?? 0);
    if (!!a.onHold !== !!b.onHold) return a.onHold ? 1 : -1;
    return (dueKey(a) || "9999").localeCompare(dueKey(b) || "9999") || (a.index ?? 0) - (b.index ?? 0);
  });
}
export function dueOrders(orders: Order[], now = today()) {
  const open = orders.filter((order) => active(order) && !order.onHold && dueKey(order) && dueKey(order) <= now)
    .sort((a, b) => dueKey(a).localeCompare(dueKey(b)) || a.id.localeCompare(b.id));
  return { late: open.filter((order) => dueKey(order) < now), today: open.filter((order) => dueKey(order) === now) };
}
export function matches(order: Order, search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const text = [order.customerName, order.design, order.size, order.notes, order.id, order.status, order.etsyOrder?.receiptId, dayLabel(dueKey(order)),
    order.shippingDetails?.name, order.shippingDetails?.city, order.shippingDetails?.state].filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

export function moving(order: Order, stage: Stage, now = Date.now()): Changes {
  return { status: stage, prevStatus: null, ...(stage === "Done" ? { completedAt: now, ...(order.onHold ? resuming(order) : {}) } : {}) };
}
/** Keeps the days left where they are until the order is resumed. A new order waits in On Deck. */
export function pausing(order: Order, now = today()): Changes {
  const due = dueKey(order), stage = stageOf(order);
  return { onHold: true, dueDate: due || order.dueDate || "", dueDatePauseOffsetDays: due ? daysBetween(now, due) : null,
    ...(stage === "New" || stage === "On Deck" ? { status: "On Deck", prevStatus: null } : {}), ...(order.status === "Wip" ? { isWip: true } : {}) };
}
export function resuming(order: Order): Changes {
  return { onHold: false, dueDate: dueKey(order) || order.dueDate || "", dueDatePauseOffsetDays: null };
}
export function dueOn(order: Order, day: string, now = today()): Changes {
  return { dueDate: day, ...(order.onHold ? { dueDatePauseOffsetDays: daysBetween(now, day) } : {}) };
}

/** Only the fields that differ, with the values this computer last saw, so nobody's edit is overwritten. */
export function patchFor(order: Order, changes: Changes) {
  const updates: Changes = {}, expected: Changes = {};
  for (const [field, value] of Object.entries(changes)) {
    const before = (order as Changes)[field] ?? null;
    const pausing = field === "dueDate" && "onHold" in changes && changes.onHold !== !!order.onHold;
    if (JSON.stringify(value) === JSON.stringify(before) && !pausing) continue;
    if (field === "completedAt" && value === null) continue;
    updates[field] = value;
    if (field !== "completedAt") expected[field] = before;
  }
  return { id: order.id, updates, expected };
}

/** The order behind a conversation. A shared name alone is only a suggestion. */
export function ordersFor(thread: { name: string; link: string; receipt: string }, orders: Order[]): { order: Order; sure: boolean }[] {
  const link = /^https:\/\/www\.etsy\.com\/messages\/\d+$/.test(thread.link) ? thread.link : "";
  const exact = orders.filter((order) => (thread.receipt && order.etsyOrder?.receiptId === thread.receipt)
    || (link && new RegExp(`${link.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?!\\d)`).test(order.notes ?? "")));
  if (exact.length) return exact.map((order) => ({ order, sure: true }));
  if (thread.name.split(" ").filter(Boolean).length < 2) return [];
  return orders.filter((order) => customer(order).localeCompare(thread.name, "en", { sensitivity: "base" }) === 0).map((order) => ({ order, sure: false }));
}

export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
