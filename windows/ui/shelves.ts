// The inbox as the sidebar and list show it: which shelf is open, what is on it and which conversation is chosen. The same rules as the Mac app (Library.swift).
import { Model } from "./model.ts";
import { atSignOut } from "./nav.ts";
import { store, type Thread } from "./store.ts";

export type Shelf = "inbox" | "ready" | "needs" | "alert" | "pinned" | "sent" | "archive" | "all";
export const SHELVES: Record<Shelf, { name: string; icon: string }> = {
  inbox: { name: "Inbox", icon: "tray" }, ready: { name: "Drafts", icon: "checkmark.circle" }, needs: { name: "Needs reply", icon: "flag" }, alert: { name: "Shop alerts", icon: "bell" },
  pinned: { name: "Pinned", icon: "pin" }, sent: { name: "Sent", icon: "paperplane" }, archive: { name: "Archive", icon: "archivebox" }, all: { name: "All threads", icon: "square.stack" },
};
export const SOURCES = ["All", "Etsy", "Gmail", "Shopify", "WoodForm"];
const MOVING = ["saving", "waiting", "taken"], SETTLE_MS = 30_000, UNDO_MS = 8_000, SENT_MS = 2_500;
/** What was asked of the Mac last, while the Mac's copy doesn't show it yet. */
function pending(thread: Thread, type: string) {
  const ask = store.asks.findLast((one) => one.type === type && one.thread === thread.id && one.version === thread.updatedAt);
  return ask && (MOVING.includes(ask.state) || (ask.state === "done" && ask.answer?.ok && Date.now() - ask.at < SETTLE_MS)) ? ask : null;
}
export const isSending = (thread: Thread) => thread.state === "sending" || MOVING.includes(store.sendOf(thread)?.state ?? "");
/** The state to show. A mark made here counts at once. */
export function stateOf(thread: Thread) {
  if (isSending(thread)) return "sending";
  const how = pending(thread, "mark") && inbox.marks.get(thread.id);
  if (how === "read" && ["ready", "needs", "alert"].includes(thread.state)) return "closed";
  if (how === "sent" && ["ready", "needs"].includes(thread.state)) return "sent";
  if (how === "undo" && ["closed", "sent"].includes(thread.state)) return "needs";
  return thread.state;
}
export const isPinned = (thread: Thread) => (pending(thread, "pin") ? inbox.pins.get(thread.id) ?? thread.pinned : thread.pinned);
const HOLD = "On hold per Akiva.";
/** Only the first paragraph of the summary describes a hold. Null when the reply isn't on hold. */
export function holdOf(thread: Thread) {
  const text = thread.summary.trim();
  return text.startsWith(HOLD) ? { reason: text.slice(HOLD.length).replace(/\r\n/g, "\n").split("\n\n")[0].trim() } : null;
}
export const HOLD_TITLE = "On hold — Akiva asked to wait";
const has = (shelf: Shelf, state: string, pinned: boolean, notice: boolean) => state !== "sending" && (shelf === "inbox" ? !notice && ["ready", "needs", "alert", "pending"].includes(state) : shelf === "archive" ? state === "closed" : shelf === "pinned" ? pinned : shelf === "all" || state === shelf);
/** A message on one line, for lists. Links are left out when there are words to show. */
export function oneLine(text: string) { const words = text.split(/\s+/).filter(Boolean), plain = words.filter((word) => !/^https?:\/\//.test(word)); return (plain.length ? plain : words).join(" "); }
export function snippet(thread: Thread) {
  if (thread.subject === "Store alert") return "Review the order email in Gmail.";
  if (thread.notice && thread.summary) return thread.summary;
  const last = thread.messages.at(-1), prior = thread.messages.at(-2), SHORT = 26;
  if (last && !last.us && last.body.length < SHORT && (last.body.startsWith("*") || last.body.endsWith("*")) && prior && !prior.us && prior.body) return `${prior.body}  ·  ${last.body}`;
  if (last?.body) return (last.us ? "You · " : "") + last.body;
  return thread.summary && !holdOf(thread) ? thread.summary : "Open the original conversation.";
}
/** Everything a search looks through, except the draft being written. A changed conversation arrives as a new object. */
const searchable = new WeakMap<Thread, string>();
function wordsOf(thread: Thread) {
  const known = searchable.get(thread), ship = thread.shipment;
  if (known !== undefined) return known;
  const words = [thread.name, thread.subject, thread.summary, thread.notes, thread.note, thread.source, ...thread.messages.map((one) => one.body), ...thread.files.map((one) => one.name),
    ...(ship ? [ship.order, `#${ship.order}`, ship.carrier, ship.title, ship.eta, ...ship.links.map((one) => one.number)] : [])].join("\n").toLowerCase();
  searchable.set(thread, words);
  return words;
}
function matches(thread: Thread, search: string) { const query = search.trim().toLowerCase(); return !query || wordsOf(thread).includes(query) || store.draftOf(thread).toLowerCase().includes(query); }

class Inbox extends Model {
  shelf: Shelf = "inbox"; search = ""; source = "All"; selected = ""; tab: "Conversation" | "Files" | "Notes" = "Conversation";
  /** The last conversation marked by hand, for a few seconds of undo. */
  lastMark: { id: string; name: string; sent: boolean } | null = null;
  /** Replies that just went out, shown briefly above the list. */
  justSent = new Set<string>();
  marks = new Map<string, "read" | "sent" | "undo">(); pins = new Map<string, boolean>();
  /** Goes up to put the cursor in the search box. */
  find = 0;
  /** Where the open conversation sits. When it leaves, the one that moves up into its place opens next. */
  private place = 0;
  private timer = 0;
  private outgoing = new Set<string>();

  constructor() {
    super();
    store.subscribe(() => {
      const now = new Set(store.threads.filter(isSending).map((one) => one.id));
      for (const id of this.outgoing) if (!now.has(id) && store.threads.find((one) => one.id === id)?.state === "sent") { this.justSent.add(id); setTimeout(() => { this.justSent.delete(id); this.changed(); }, SENT_MS); }
      if (now.has(this.selected) && !this.outgoing.has(this.selected)) this.selected = this.list().at(this.place)?.id ?? this.list().at(-1)?.id ?? "";
      this.outgoing = now;
      this.changed();
    });
  }
  set(change: Partial<Pick<Inbox, "search" | "source" | "tab" | "find">>) { Object.assign(this, change); if ("search" in change || "source" in change) this.settle(true); this.changed(); }
  list(): Thread[] {
    return store.threads.filter((one) => !isSending(one) && (this.source === "All" || one.source === this.source) && (this.search.trim() ? matches(one, this.search) : has(this.shelf, stateOf(one), isPinned(one), !!one.notice)))
      .sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  }
  /** Replies on their way, then the ones that just went out. */
  going() { return [...store.threads.filter(isSending), ...store.threads.filter((one) => this.justSent.has(one.id) && !isSending(one))]; }
  current(list = this.list()): Thread | undefined {
    const out = store.threads.find((one) => one.id === this.selected && isSending(one));
    if (out) return out;
    const at = list.findIndex((one) => one.id === this.selected);
    if (at >= 0) { this.place = at; return list[at]; }
    return list[Math.min(this.place, list.length - 1)];
  }
  private settle(top: boolean) { const list = this.list(); if (list.some((one) => one.id === this.selected)) return; if (top) this.place = 0; this.selected = (top ? list[0] : this.current(list))?.id ?? ""; }
  select(id: string) { if (this.selected !== id) { this.selected = id; this.tab = "Conversation"; this.changed(); } }
  open(shelf: Shelf) { Object.assign(this, { shelf, source: "All", search: "", place: 0, tab: "Conversation" }); this.selected = this.list()[0]?.id ?? ""; this.changed(); }
  jump(id: string) { this.open("all"); this.select(id); }
  step(by: number) { const list = this.list(); if (!list.length) return; const at = Math.max(0, list.findIndex((one) => one.id === this.current(list)?.id)); this.select(list[(at + by + list.length) % list.length].id); }
  pin(thread: Thread) { const on = !isPinned(thread); this.pins.set(thread.id, on); void store.tell("pin", thread, { on }); this.changed(); }
  mark(thread: Thread, how: "read" | "sent" | "undo") {
    this.current();
    this.marks.set(thread.id, how);
    void store.tell("mark", thread, { how });
    clearTimeout(this.timer);
    this.lastMark = how === "undo" ? null : { id: thread.id, name: thread.name, sent: how === "sent" };
    this.timer = window.setTimeout(() => { this.lastMark = null; this.changed(); }, UNDO_MS);
    this.changed();
  }
  undoMark() { const thread = store.threads.find((one) => one.id === this.lastMark?.id); if (thread) { this.mark(thread, "undo"); this.select(thread.id); } }
  clear() { clearTimeout(this.timer); Object.assign(this, { shelf: "inbox", search: "", source: "All", selected: "", tab: "Conversation", lastMark: null, place: 0 }); this.justSent.clear(); this.marks.clear(); this.pins.clear(); this.outgoing.clear(); this.changed(); }
}
export const inbox = new Inbox();
atSignOut(() => inbox.clear());
/** How many conversations each shelf holds. */
export function counts() {
  const all = Object.fromEntries(Object.keys(SHELVES).map((shelf) => [shelf, 0])) as Record<Shelf, number>, shelves = Object.keys(SHELVES) as Shelf[];
  for (const one of store.threads) { const state = stateOf(one), pinned = isPinned(one); for (const shelf of shelves) if (has(shelf, state, pinned, !!one.notice)) all[shelf]++; }
  return all;
}
