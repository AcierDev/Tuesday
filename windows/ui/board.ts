// The orders on the dashboard and everything that keeps them current. The same steps as the Mac app (OrderDesk.swift).
import { days } from "./days.ts";
import { Model, saved } from "./model.ts";
import { orderChanges, send } from "./native.ts";
import { applied, company, COMPANIES, customer, dueKey, MatchIndex, newestFirst, ORDER_FIELDS, patchFor, position, receipt, showsOnBoard, type Changes, type Match, type Order, type Parcel, type Talk, inStage, averagePace, PACE, type PaceDay } from "./orders.ts";
import { store } from "./store.ts";

const TIMING = { refreshMs: 120_000, changeMs: 400, refusalMs: 5_000, shippingMs: 600_000, numbersMs: 300_000, photosMs: 600_000, photosPendingMs: 20_000, pastMs: 600_000, pickupMs: 60_000 };
const DONE_PAGE = 50, MAX_REFUSALS = 2, NEW_LABEL_HOURS = 12, HOUR_MS = 3_600_000, PAST_MOST = "20";
export type LabelCount = { total: number; unused?: number; latestCreatedAt?: number | null };
export const isNewLabel = (count?: LabelCount) => !!count?.latestCreatedAt && Date.now() >= count.latestCreatedAt && Date.now() - count.latestCreatedAt < NEW_LABEL_HOURS * HOUR_MS;
/** The same data as before keeps its old objects, so only what changed is drawn again. */
const texts = new WeakMap<object, string>(), textOf = (one: object) => { let text = texts.get(one); if (text === undefined) texts.set(one, text = JSON.stringify(one)); return text; };
function keepOrders(old: Order[], next: Order[]) {
  const before = new Map(old.map((one) => [one.id, one])), list = next.map((one) => { const was = before.get(one.id); return was && textOf(was) === textOf(one) ? was : one; });
  return list.length === old.length && list.every((one, at) => one === old[at]) ? old : list;
}
function keepAll<Value extends object>(old: Record<string, Value>, next: Record<string, Value>) {
  const list = Object.entries(next).map(([key, one]) => [key, old[key] && textOf(old[key]) === textOf(one) ? old[key] : one] as const);
  return list.length === Object.keys(old).length && list.every(([key, one]) => one === old[key]) ? old : Object.fromEntries(list);
}
type Undo = { text: string; order: Order; deletion: boolean };

type Past = { at: number; found: Match[] | null; failed: boolean };
export type Context = { matches: Match[]; past: Match[]; primary?: Match; extra: number; none: string; /** The search of finished orders it was made with. */ kept?: Past };

class Board extends Model {
  state: "loading" | "ready" | "failed" = "loading";
  orders: Order[] = [];
  ordersAllowed = false;
  /** When the board last answered. */
  checked = 0;
  /** Finished orders, newest first, one page at a time. */
  done: Order[] | null = null;
  moreDone = false;
  loadingDone = false;
  parcels: Record<string, Parcel[]> = {};
  /** Orders with a label. */
  labeled = new Set<string>();
  /** How many labels each order has, and when the last one was added. */
  labelCounts: Record<string, LabelCount> = {};
  /** The last change, so it can be taken back. */
  undo: Undo | null = null;
  notice = "";
  /** Others that keep themselves current: run after each board check. */
  private followers: (() => void)[] = [];
  private index = new MatchIndex();
  private finished = new MatchIndex();
  private indexed: unknown[] = [];
  private refusals = 0;
  private busy = false;
  private again = false;
  /** Counts saves and sign-ins, so an answer that started before one is never shown after it. */
  private edits = 0;
  private line: Promise<unknown> = Promise.resolve();
  private soon = 0;
  private timer = 0;
  private arranged = "";
  private recorded = "";
  private shippingChecked = 0;
  private doneSearch = "";
  private doneTurn = 0;

  constructor() { super(); orderChanges.heard(() => this.refreshSoon()); }
  /** Runs after each successful check of the board, and once at sign-in. */
  follow(action: () => void) { this.followers.push(action); }
  start() { clearInterval(this.timer); this.timer = window.setInterval(() => this.refresh(), TIMING.refreshMs); this.refresh(); }
  /** At sign-out. */
  clear() {
    this.edits++; this.doneTurn++;
    clearInterval(this.timer); clearTimeout(this.soon);
    void orderChanges.listen(false);
    Object.assign(this, { state: "loading", orders: [], ordersAllowed: false, checked: 0, done: null, moreDone: false, loadingDone: false, parcels: {}, labeled: new Set(), labelCounts: {}, undo: null, notice: "" });
    this.arranged = this.recorded = this.doneSearch = ""; this.shippingChecked = 0; this.refusals = 0;
    this.changed();
  }

  refresh() {
    if (!store.viewer) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true; this.again = false;
    void this.check(this.edits).finally(() => { this.busy = false; if (this.again) this.refresh(); });
  }
  private async check(turn: number) {
    const { status, data } = await send<Order[]>("/api/items", { query: { fields: ORDER_FIELDS } });
    // Something was saved meanwhile, or a different person signed in.
    if (turn !== this.edits) { this.again = true; return; }
    if (status === 200 && Array.isArray(data)) {
      const next = data.filter((one) => one && typeof one.id === "string" && one.id);
      this.ordersAllowed = true;
      this.orders = keepOrders(this.orders, next);
      this.checked = Date.now(); this.refusals = 0; this.state = "ready";
    } else if (status === 401) {
      // One refusal can be a hiccup while the server restarts. Two in a row mean the sign-in is over.
      if (++this.refusals >= MAX_REFUSALS) return void store.signOut(true);
      this.state = "failed"; this.changed();
      return this.refreshSoon(TIMING.refusalMs);
    } else if (status === 403) { this.ordersAllowed = false; this.state = "ready"; this.orders = []; this.done = null; }
    else { this.state = "failed"; return this.changed(); }
    this.changed();
    for (const follower of this.followers) follower();
    if (status !== 200) return;
    void orderChanges.listen(true);
    this.recordDay();
    if (!this.done && !this.loadingDone) this.loadDone();
    if (Date.now() - this.shippingChecked > TIMING.shippingMs) await this.refreshShipping();
    await this.arrange();
  }
  /** Makes sure today's debt and backlog are on record for the charts. The server keeps the first one it gets each day. */
  private recordDay() {
    if (this.recorded === days.today()) return;
    this.recorded = days.today();
    void send("/api/debt-snapshots", { method: "POST" });
    void send("/api/backlog-snapshots", { method: "POST" });
  }
  /** Asks the server to move orders into On Deck as their dates come up, as the website does. */
  private async arrange() {
    const key = this.orders.map((one) => `${one.id}|${one.status ?? ""}|${dueKey(one)}|${!!one.onHold}`).sort().join("\n") + days.today();
    if (key === this.arranged) return;
    this.arranged = key;
    if ((await send("/api/items/reconcile-on-deck", { method: "POST" })).status !== 200) { this.arranged = ""; return; }
    this.refresh();
  }
  refreshSoon(after = TIMING.changeMs) { clearTimeout(this.soon); this.soon = window.setTimeout(() => this.refresh(), after); }

  loadDone({ search, more = false }: { search?: string; more?: boolean } = {}) {
    if (search !== undefined) { if (search === this.doneSearch) return; this.doneSearch = search; this.done = null; }
    if (more && this.loadingDone) return;
    const turn = ++this.doneTurn, before = more ? this.done ?? [] : [];
    this.loadingDone = true;
    this.changed();
    void (async () => {
      const { status, data } = await send<Order[]>("/api/items", { query: { fields: ORDER_FIELDS, status: "Done", includeDone: "true", limit: String(DONE_PAGE), offset: String(before.length), ...(this.doneSearch ? { search: this.doneSearch } : {}) } });
      if (turn !== this.doneTurn) return;
      this.loadingDone = false;
      if (status !== 200 || !Array.isArray(data)) { this.done ??= []; this.notice = "Couldn’t load finished orders. Try again."; return this.changed(); }
      const shown = new Set(before.map((one) => one.id));
      this.done = [...before, ...data.filter((one) => !shown.has(one.id))];
      this.moreDone = data.length === DONE_PAGE;
      this.changed();
    })();
  }

  async refreshShipping() {
    const turn = this.edits;
    const [tracking, old, fresh] = await Promise.all([send<{ orderId?: string; trackers?: Parcel[] }[]>("/api/order-tracking"), send<{ files: string[] }>("/api/shipping/pdfs"), send<{ summaries: Record<string, LabelCount> }>("/api/shipping/labels/summary")]);
    if (!store.viewer) return;
    this.shippingChecked = Date.now();
    if (tracking.status === 200 && Array.isArray(tracking.data)) {
      const parcels: Record<string, Parcel[]> = {};
      for (const row of tracking.data) if (row.orderId) parcels[row.orderId] = [...(parcels[row.orderId] ?? []), ...(row.trackers ?? [])];
      this.parcels = keepAll(this.parcels, parcels);
    }
    // Both lists are needed to know that an order has no label.
    if (turn <= this.edits && old.status === 200 && old.data?.files && fresh.status === 200 && fresh.data?.summaries) {
      this.labelCounts = keepAll(this.labelCounts, fresh.data.summaries);
      const labeled = new Set([...old.data.files.flatMap(ordersOfLabel), ...Object.entries(fresh.data.summaries).filter(([, one]) => one.total > 0).map(([id]) => id)]);
      if (labeled.size !== this.labeled.size || [...labeled].some((id) => !this.labeled.has(id))) this.labeled = labeled;
    }
    this.changed();
  }

  // MARK: Changes

  order(id: string) { return this.orders.find((one) => one.id === id) ?? this.done?.find((one) => one.id === id); }
  /** Shows the change at once, then saves it. Returns what went wrong, or "". One at a time, so a quick second change builds on the first. */
  save(order: Order, changes: Changes, undo?: string): Promise<string> {
    const work = this.line.then(() => this.perform(order, changes, undo));
    this.line = work;
    return work.then((problem) => { this.notice = problem; this.changed(); return problem; });
  }
  private async perform(order: Order, changes: Changes, undo?: string) {
    const now = this.order(order.id) ?? order, patch = patchFor(now, changes);
    if (!Object.keys(patch.updates).length) return "";
    this.edits++;
    this.place(applied(now, patch.updates));
    const { status, data } = await send<{ item?: Order; error?: string }>("/api/items", { method: "PATCH", json: patch });
    this.edits++;
    this.refreshSoon();
    if (status === 200) {
      this.place(data?.item ?? applied(now, patch.updates));
      if (undo) this.undo = { text: undo, order: now, deletion: changes.deleted === true };
      return "";
    }
    this.place(status === 409 ? data?.item ?? now : now);
    if (!status) return "Couldn’t save that. Check your connection and try again.";
    if (status === 409) return "Someone else just changed this order. Check it and try again.";
    return (status === 400 && data?.error) || "Couldn’t save that. Try again.";
  }
  takeBack() {
    const last = this.undo;
    if (!last) return;
    this.undo = null;
    // A deleted order is gone from the board, and nothing else about it changed.
    if (last.deletion) void this.save({ ...last.order, deleted: true }, { deleted: false }); else void this.save(last.order, position(last.order));
  }
  /** Puts an order where it now belongs. */
  place(order: Order) {
    const swap = (list: Order[]) => (list.some((one) => one.id === order.id) ? list.map((one) => (one.id === order.id ? order : one)) : null);
    const without = (list: Order[]) => list.filter((one) => one.id !== order.id);
    if (showsOnBoard(order) && order.status !== "Done") { this.orders = swap(this.orders) ?? [...this.orders, order]; this.done = this.done && without(this.done); }
    else { this.orders = without(this.orders); this.done = this.done && (showsOnBoard(order) ? swap(this.done) ?? [order, ...this.done] : without(this.done)); }
    this.changed();
  }
  /** Adds an order. The caller keeps the same id when trying again, so a lost reply can't add it twice. Returns what went wrong, or "". */
  async add(id: string, fields: Changes) {
    const found = await send<Order[]>("/api/items", { query: { ids: id } });
    if (found.status === 200 && found.data?.[0]) { this.place(found.data[0]); return ""; }
    const failed = "Couldn’t add the order. Your entries are still here. Try again.";
    const order = { painted: "", backboard: "", glued: "", packaging: "", boxes: "", notes: "", labels: "", ...fields, id, index: inStage(this.orders, "New").length, createdAt: Date.now(),
      status: "New", visible: true, deleted: false, isScheduled: false } as Order;
    const { status, data } = await send<Order & { error?: string }>("/api/items", { method: "POST", json: order });
    if (status !== 200) return data?.error ?? failed;
    this.edits++;
    this.place(data?.id ? data : order);
    this.refreshSoon();
    // The same text to the team that the website sends for a new order.
    void send("/api/notifications", { method: "POST", json: { customerName: (order.customerName ?? "").slice(COMPANIES[company(order)].length), size: order.size ?? "", design: order.design ?? "" } });
    return "";
  }
  async review(order: Order, reopen: boolean) {
    this.edits++;
    const ok = (await send("/api/items/etsy-review", { method: "POST", json: { orderId: order.id, action: reopen ? "reopen" : "review" } })).status === 200;
    this.edits++;
    if (ok) this.place({ ...(this.order(order.id) ?? order), etsyImportReview: reopen });
    this.notice = ok ? "" : "Couldn’t save the Etsy review. Try again.";
    this.changed();
    this.refreshSoon();
  }

  // MARK: Orders beside a conversation

  private reindex() {
    if (this.indexed[0] === this.orders && this.indexed[1] === this.done) return;
    this.indexed = [this.orders, this.done];
    this.index = new MatchIndex(this.orders); this.finished = new MatchIndex(this.done ?? []);
  }
  private past = new Map<string, Past>();
  /** Answers of context(), kept until the orders behind them change. */
  private contexts = new WeakMap<Talk, Context>();
  private contextsFrom: unknown[] = [];
  private searches = (talk: Talk) => [/^https:\/\/www\.etsy\.com\/[^?#]*?([^/?#]+)\/?(?:[?#]|$)/.exec(talk.link)?.[1], talk.name.split(" ").filter(Boolean).length > 1 ? talk.name : ""].filter((one): one is string => !!one);
  /** Looks through finished orders for this customer. Only opening a conversation asks for it. */
  async loadPast(talk: Talk) {
    const kept = this.past.get(talk.id), searches = this.searches(talk);
    if (this.state !== "ready" || !this.ordersAllowed || !searches.length || (kept && Date.now() - kept.at < TIMING.pastMs)) return;
    this.past.set(talk.id, { at: Date.now(), found: kept?.found ?? null, failed: false });
    const all = new Map<string, Order>();
    for (const search of searches) {
      const { status, data } = await send<Order[]>("/api/items", { query: { fields: ORDER_FIELDS, status: "Done", includeDone: "true", limit: PAST_MOST, offset: "0", search } });
      if (status !== 200 || !Array.isArray(data)) { this.past.set(talk.id, { at: 0, found: kept?.found ?? null, failed: true }); return this.changed(); }
      for (const order of data) all.set(order.id, order);
    }
    this.past.set(talk.id, { at: Date.now(), found: newestFirst(new MatchIndex([...all.values()]).matches(talk, true)), failed: false });
    this.changed();
  }
  /** The orders for a conversation. `none` says why there aren't any. */
  context(talk: Talk): Context {
    this.reindex();
    const kept = this.past.get(talk.id), from = [this.orders, this.done, this.state, this.ordersAllowed];
    if (from.some((one, at) => one !== this.contextsFrom[at])) { this.contexts = new WeakMap(); this.contextsFrom = from; }
    const known = this.contexts.get(talk);
    if (known && known.kept === kept) return known;
    const made = this.makeContext(talk, kept);
    this.contexts.set(talk, made);
    return made;
  }
  private makeContext(talk: Talk, kept?: Past): Context {
    const matches = this.index.matches(talk), seen = new Set(matches.map((one) => one.order.id));
    const past = newestFirst([...this.finished.matches(talk, true), ...(kept?.found ?? [])].filter((one) => !seen.has(one.order.id) && !!seen.add(one.order.id)));
    const why = this.state === "loading" ? "Checking orders…" : this.state === "failed" || !this.ordersAllowed ? "Orders unavailable" : kept?.failed ? "Past orders unavailable" : !kept?.found && this.searches(talk).length ? "No open order" : "No order found";
    return { kept, matches, past, primary: matches.find((one) => one.verified) ?? past.find((one) => one.verified) ?? matches[0] ?? past[0], extra: Math.max(0, matches.length + past.length - 1),
      none: talk.receipt ? `Order #${talk.receipt} · Details unavailable` : why };
  }
}
/** Label files are named order.pdf or order-2.pdf. An order id can end in a number itself, so give both readings. */
export function ordersOfLabel(file: string) { const stem = file.replace(/\.pdf$/i, ""), first = stem.replace(/-\d+$/, ""); return first === stem ? [stem] : [stem, first]; }
export const board = new Board();

// MARK: The numbers in the dashboard's left strip

class ShopNumbers extends Model {
  health: number | null = null; forecast: number | null = null; glued: number | null = null; gluedOrders = 0;
  debtLine: number[] = []; backlogLine: number[] = [];
  private at = 0; private busy = false; private turn = 0;
  async load() {
    if (this.busy || Date.now() - this.at < TIMING.numbersMs || !store.can("stats")) return;
    this.busy = true;
    const turn = this.turn, today = days.today(), lookback = { days: String(PACE.lookback) };
    const [health, glued, debt, backlog] = await Promise.all([send<{ total: number }>("/api/stats/health"),
      send<{ events: { dayKey: string; squares: number }[]; buckets: PaceDay[] }>("/api/stats/glued", { query: { start: days.shift(today, -PACE.lookback), end: today } }),
      send<{ series: { totalDebt?: number }[] }>("/api/debt-snapshots", { query: lookback }), send<{ series: { squares?: number }[] }>("/api/backlog-snapshots", { query: lookback })]);
    this.busy = false;
    if (turn !== this.turn) return;
    if (health.ok && health.data) this.health = Math.round(health.data.total);
    if (glued.ok && glued.data) {
      this.forecast = this.steady(Math.round(averagePace(glued.data.buckets, today)));
      const events = glued.data.events.filter((one) => one.dayKey === today);
      this.glued = Math.trunc(events.reduce((sum, one) => sum + one.squares, 0)); this.gluedOrders = events.length;
      // Tries again at the next check when this one didn't come through.
      if (this.health !== null) this.at = Date.now();
    }
    const numbers = (list?: (number | undefined)[]) => (list ?? []).filter((one): one is number => typeof one === "number");
    if (debt.ok) this.debtLine = numbers(debt.data?.series.map((one) => one.totalDebt));
    if (backlog.ok) this.backlogLine = numbers(backlog.data?.series.map((one) => one.squares));
    this.changed();
  }
  /** The forecast stays put all day, as on the website. A new one is taken from five past midnight. */
  private steady(live: number) {
    const DELAY_MS = 5 * 60_000, day = days.today(Date.now() - DELAY_MS), kept = saved.read<{ day: string; value: number } | null>("forecast", null);
    if (kept?.day === day) return kept.value;
    saved.write("forecast", { day, value: live });
    return live;
  }
  clear() { this.turn++; this.busy = false; this.at = 0; this.health = this.forecast = this.glued = null; this.gluedOrders = 0; this.debtLine = []; this.backlogLine = []; this.changed(); }
}
export const numbers = new ShopNumbers();

// MARK: Whether FedEx is coming today

type Pickup = { state: "scheduled" | "none" | "unconfirmed"; label: string; detail?: string };
const UNKNOWN: Pickup = { state: "unconfirmed", label: "FedEx pickup not confirmed", detail: "The pickup status couldn’t be checked just now." };
class PickupDesk extends Model {
  pickup = UNKNOWN;
  /** Anything but a complete answer counts as not confirmed, never as the last answer. */
  async check() {
    const { status, data } = await send<Pickup>("/api/shipping/fedex-pickup-status");
    const next = status === 200 && data?.label && ["scheduled", "none", "unconfirmed"].includes(data.state) ? data : UNKNOWN;
    if (JSON.stringify(next) !== JSON.stringify(this.pickup)) { this.pickup = next; this.changed(); }
  }
}
export const pickups = new PickupDesk();
export const PICKUP_MS = TIMING.pickupMs;

// MARK: Customers' profile pictures. Only exact links count, never a shared name.

const PHOTO_HOSTS = ["etsystatic.com", "googleusercontent.com"];
const trusted = (text?: string) => { if (!text || !URL.canParse(text)) return ""; const url = new URL(text); return url.protocol === "https:" && !url.port && !url.username && PHOTO_HOSTS.some((host) => url.host === host || url.host.endsWith(`.${host}`)) ? url.href : ""; };
class Photos extends Model {
  private photos: Record<string, string> = {};
  private threads = new Map<string, string>();
  private from: unknown[] = [];
  private next = 0; private turn = 0; private loading = false;
  async follow() {
    if (this.loading || Date.now() < this.next) return;
    this.loading = true;
    const turn = this.turn, { status, data } = await send<{ photos: Record<string, string>; pending: boolean }>("/api/buyer-photos");
    if (turn !== this.turn) return;
    this.loading = false; this.next = Date.now() + TIMING.photosMs;
    if (status !== 200 || !data) return;
    this.photos = data.photos; this.from = []; this.changed();
    if (data.pending) { this.next = Date.now() + TIMING.photosPendingMs; setTimeout(() => { if (turn === this.turn) void this.follow(); }, TIMING.photosPendingMs); }
  }
  forOrder(order: Order) { return trusted(this.photos[receipt(order)]); }
  /** The address the Mac saved with a conversation comes last. */
  forTalk(talk: { receipt: string; link: string; photo?: string }) {
    if (this.from[0] !== board.orders || this.from[1] !== board.done) {
      this.from = [board.orders, board.done]; this.threads.clear();
      for (const order of [...board.orders, ...(board.done ?? [])]) { const url = this.forOrder(order); if (url) for (const [link] of (order.notes ?? "").matchAll(/https:\/\/www\.etsy\.com\/messages\/[0-9]+/g)) this.threads.set(link, url); }
    }
    return trusted(this.photos[talk.receipt]) || (this.threads.get(talk.link) ?? "") || trusted(talk.photo);
  }
  clear() { this.turn++; this.loading = false; this.next = 0; this.photos = {}; this.threads.clear(); this.from = []; this.changed(); }
}
export const photos = new Photos();

board.follow(() => { void numbers.load(); void photos.follow(); });
export { customer };
