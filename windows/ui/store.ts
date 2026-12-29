import { LIMITS, SIGN_OFF, TIMING } from "./config.ts";
import { forgetSite, news, request, secrets, type News } from "./native.ts";
import { dueKey, ORDER_FIELDS, patchFor, type Changes, type Order } from "./orders.ts";
import { fromBase64, newId, readPairing, Sealer, toBase64, type Pairing } from "./seal.ts";
import { Shelf } from "./shelf.ts";

export type Viewer = { kind: string; id?: string; name?: string; username?: string; role?: string; areas?: string[] };
export type Line = { id: string; us: boolean; body: string; at: string; /** Marks of the files that came with it. */ files?: string[] };
/** The Mac sends every file as a picture. A PDF arrives as its pages, one under the other. */
export type FileRef = { id: string; name: string; kind: "image" | "pdf"; /** The Mac's own mark for it. */ mark: string };
export type Thread = {
  type: "thread"; id: string; name: string; subject: string; source: string; state: string; updatedAt: string; receivedAt: string;
  summary: string; notes: string; note: string; draft: string; stale: string; pinned: boolean; urgency: string; link: string; receipt: string;
  /** How a reply goes out: "etsy", "gmail" or "" when it can't from here. */
  reply: string; problem: string; sending: string; markedSent: boolean; messages: Line[]; files: FileRef[];
  /** Marks of the files that go out with the reply. Missing from an older Mac app, like the next one. */
  attach?: string[];
  /** A sale or order, not something a customer wrote. */
  notice?: boolean;
  /** An Etsy reply on its way that can still be canceled. */
  stop?: boolean;
  shipment: { order: string; carrier: string; packages: number; title: string; eta: string; links: { number: string; url: string }[] } | null;
};
export type Desk = { type: "desk"; gmail: boolean; savedReplies: { id: string; title: string; text: string }[]; troubles: string[] };
type Row = { id: string; rev: number; data: string | null };
type Command = { id: string; state: string; at: string; stateAt: string; result: string | null };
export type Answer = { ok: boolean; message?: string; reply?: string; recipient?: string; subject?: string; token?: string; state?: string };
/** Something asked of the Mac, remembered on this computer until it is settled. */
export type Ask = { id: string; type: string; thread: string; version: string; body?: string; files?: string[]; at: number; state: "saving" | "waiting" | "taken" | "done" | "canceled" | "failed"; answer?: Answer };

const KEY = "pairing", MEMBER = "member";
const OK = 200, CREATED = 201, UNAUTHORIZED = 401, FORBIDDEN = 403, CONFLICT = 409;
const OFFLINE = "Can’t reach Everwood. Check your connection.";
const same = (a: string[], b: string[]) => a.length === b.length && a.every((one) => b.includes(one));
const read = <T>(name: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(name) ?? "") as T; } catch { return fallback; } };
const write = (name: string, value: unknown) => localStorage.setItem(name, JSON.stringify(value));

class Store {
  ready = false;
  viewer: Viewer | null = read(MEMBER, null);
  paired = false;
  /** The Mac was given a new code, so this computer's key is no longer used. */
  unpaired = false;
  threads: Thread[] = [];
  desk: Desk | null = null;
  asks: Ask[] = [];
  /** Words typed here that the Mac hasn't confirmed yet. */
  drafts: Record<string, { version: string; body: string }> = {};
  /** Files chosen here that the Mac hasn't confirmed yet. */
  picks: Record<string, { version: string; files: string[] }> = {};
  macSeenAt = 0;
  offline = false;
  loaded = false;
  orders: Order[] | null = null;
  done: Order[] | null = null;
  notice = "";

  private listeners = new Set<() => void>();
  private pairing: Pairing | null = null;
  private sealer: Sealer | null = null;
  private shelf = new Shelf();
  private rev = 0;
  private polling = false;
  private again = false;
  private timer = 0;
  private ordersTimer = 0;
  private noticeTimer = 0;
  private draftTimers = new Map<string, number>();
  private pictures = new Map<string, Promise<string>>();
  private edits = 0;
  /** Goes up at sign-out, so a late answer never lands in the next person's app. */
  private turn = 0;

  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private changed() { for (const listener of this.listeners) listener(); }
  say(text: string) {
    this.notice = text;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => { this.notice = ""; this.changed(); }, TIMING.noticeMs);
    this.changed();
  }

  get isAdmin() { return this.viewer?.role === "admin"; }
  can(area: string) { return this.isAdmin || !!this.viewer?.areas?.includes(area); }
  get macAwake() { return Date.now() - this.macSeenAt < TIMING.macAwakeMs; }

  async start() {
    try {
      if (this.isAdmin) await this.openPairing(await secrets.read(KEY));
    } catch { this.say("Couldn’t read this computer’s saved key. Connect it to your Mac again."); }
    // Someone who signed in to an older version stays signed in.
    if (!this.viewer) await this.resume();
    this.ready = true;
    this.changed();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") this.wake(); });
    news.onToken(() => void this.checkNews());
    if (this.viewer) this.wake();
  }
  wake() {
    if (!this.viewer) return;
    void this.checkMember();
    void this.checkNews();
    void this.poll();
    void this.loadOrders();
  }

  // MARK: Signing in

  async signIn(username: string, password: string): Promise<string> {
    try {
      const answer = await request<{ error?: string }>("/api/site-access", "POST", { username, password });
      if (answer.status !== OK) return answer.data?.error ?? OFFLINE;
      const me = await request<{ viewer: Viewer }>("/api/me");
      if (me.status !== OK || me.data?.viewer?.kind !== "account") return "Couldn’t sign in. Try again.";
      this.remember(me.data.viewer);
      this.wake();
      return "";
    } catch { return OFFLINE; }
  }
  private async resume() {
    const me = await request<{ viewer: Viewer }>("/api/me").catch(() => null);
    if (me?.status === OK && me.data?.viewer?.kind === "account") this.remember(me.data.viewer);
  }
  private remember(viewer: Viewer) { this.viewer = viewer; write(MEMBER, viewer); this.changed(); }
  private async checkMember() {
    const turn = this.turn;
    try {
      const me = await request<{ viewer: Viewer }>("/api/me");
      if (turn !== this.turn) return;
      if (me.status === UNAUTHORIZED) return void this.signOut(true);
      if (me.status !== OK || !me.data?.viewer) return;
      const wasAdmin = this.isAdmin;
      this.remember(me.data.viewer);
      // Someone who is no longer an admin keeps nothing of the inbox.
      if (wasAdmin && !this.isAdmin) await this.dropInbox();
    } catch { /* The screens already show that the app is offline. */ }
  }
  async signOut(expired = false) {
    this.turn++;
    clearTimeout(this.timer);
    clearTimeout(this.ordersTimer);
    this.viewer = null;
    this.orders = this.done = null;
    localStorage.removeItem(MEMBER);
    await this.dropInbox();
    if (!expired) await request("/api/site-access", "DELETE").catch(() => null);
    await forgetSite().catch(() => null);
    if (expired) this.say("Sign in again to continue.");
    this.changed();
  }

  // MARK: Connecting to the Mac

  private async openPairing(saved: string | null) {
    if (!saved) return;
    this.pairing = JSON.parse(saved) as Pairing;
    this.sealer = await Sealer.open(this.pairing);
    this.paired = true;
    const kept = await this.shelf.read(this.pairing.generation);
    this.rev = kept.rev;
    await this.take(kept.rows);
    const local = kept.local ? await this.sealer.open<{ asks: Ask[]; drafts: Store["drafts"]; picks?: Store["picks"] }>("local", kept.local).catch(() => null) : null;
    this.asks = local?.asks ?? [];
    this.drafts = local?.drafts ?? {};
    this.picks = local?.picks ?? {};
    this.loaded = kept.rev > 0;
  }
  async pair(code: string): Promise<string> {
    const pairing = readPairing(code);
    if (!pairing) return "That isn’t the code from Everwood Inbox. On your Mac, open Mail setup and press Show code or Connect a phone, then Copy code.";
    try {
      const answer = await request<{ generation: string | null }>("/api/phone-link");
      if (answer.status !== OK) return answer.status === FORBIDDEN ? "Only an admin account can connect to the inbox." : OFFLINE;
      if (!answer.data.generation) return "Sign in here with the same account as on your Mac, then try again.";
      if (answer.data.generation !== pairing.generation) return "That code is no longer in use. Show a new one on your Mac.";
      await this.dropInbox();
      await secrets.save(KEY, JSON.stringify(pairing));
      await this.openPairing(JSON.stringify(pairing));
      this.changed();
      await this.poll();
      void this.allowNews();
      return "";
    } catch { return OFFLINE; }
  }
  async dropInbox() {
    this.pairing = null; this.sealer = null; this.paired = false; this.unpaired = false; this.loaded = false;
    this.threads = []; this.desk = null; this.asks = []; this.drafts = {}; this.picks = {}; this.rev = 0; this.macSeenAt = 0;
    for (const timer of this.draftTimers.values()) clearTimeout(timer);
    this.draftTimers.clear();
    for (const picture of this.pictures.values()) void picture.then(URL.revokeObjectURL, () => null);
    this.pictures.clear();
    if (this.pushed && this.news.token) await request("/api/phone-link/device", "DELETE", { token: this.news.token }).catch(() => null);
    this.pushed = false;
    await news.stop().catch(() => null);
    await secrets.remove(KEY).catch(() => null);
    await this.shelf.clear().catch(() => null);
    this.changed();
  }

  // MARK: New message alerts

  news: News = { state: "off", token: "", test: false };
  /** True when Apple delivers the alerts, so the app needn't look by itself. */
  private pushed = false;
  async allowNews() { await this.signUp(await news.allow().catch(() => this.news)); }
  async checkNews() { if (this.paired) await this.signUp(await news.state().catch(() => this.news)); }
  private async signUp(next: News) {
    this.news = next;
    this.changed();
    if (next.state !== "on" || !next.token || this.pushed || !this.pairing) return;
    const answer = await request<{ push?: boolean }>("/api/phone-link/device", "POST", { token: next.token, test: next.test, generation: this.pairing.generation }).catch(() => null);
    this.pushed = answer?.status === CREATED && !!answer.data?.push;
  }

  // MARK: The inbox

  /** Returns false when something couldn't be read. */
  private async take(rows: Row[]) {
    const sealer = this.sealer;
    if (!sealer) return;
    const byItem = new Map(this.items);
    for (const row of rows) {
      if (row.data === null) { byItem.delete(row.id); continue; }
      try { byItem.set(row.id, await sealer.open<Thread | Desk>(`item:${row.id}`, row.data)); }
      catch { this.say("Part of the inbox couldn’t be read on this computer."); }
    }
    if (sealer !== this.sealer) return;
    this.items = byItem;
    const all = [...byItem.values()];
    this.threads = all.filter((one): one is Thread => one.type === "thread").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    this.desk = all.find((one): one is Desk => one.type === "desk") ?? null;
    for (const thread of this.threads) {
      const mine = this.drafts[thread.id];
      if (mine && (mine.body === thread.draft && mine.version === thread.updatedAt)) delete this.drafts[thread.id];
      const pick = this.picks[thread.id];
      if (pick && (pick.version !== thread.updatedAt || same(pick.files, thread.attach ?? []))) delete this.picks[thread.id];
    }
  }
  private items = new Map<string, Thread | Desk>();

  async poll() {
    if (!this.viewer || !this.isAdmin || !this.pairing || !this.sealer) return;
    if (this.polling) { this.again = true; return; }
    this.polling = true;
    this.again = false;
    clearTimeout(this.timer);
    const pairing = this.pairing, turn = this.turn;
    try {
      const answer = await request<{ generation: string | null; rev: number; macSeenAt: string | null; newsAt?: string | null; items: Row[]; commands: Command[] }>(`/api/phone-link?since=${this.rev}`);
      if (turn !== this.turn || pairing !== this.pairing) return;
      if (answer.status === UNAUTHORIZED) return void this.signOut(true);
      if (answer.status !== OK || !answer.data) throw new Error("unavailable");
      this.offline = false;
      if (answer.data.generation !== pairing.generation) { this.unpaired = true; this.changed(); return; }
      this.unpaired = false;
      this.macSeenAt = Date.parse(answer.data.macSeenAt ?? "") || 0;
      if (answer.data.items.length) {
        await this.take(answer.data.items);
        if (pairing !== this.pairing) return;
        await this.shelf.save(pairing.generation, answer.data.items, answer.data.rev);
      }
      this.rev = answer.data.rev;
      this.loaded = true;
      await this.settle(answer.data.commands);
      this.changed();
      void this.catchUp();
      if (this.news.state === "on" && document.visibilityState === "visible") await news.saw(answer.data.newsAt ?? "", !this.pushed).catch(() => null);
    } catch { if (turn === this.turn) { this.offline = true; this.changed(); } }
    finally {
      this.polling = false;
      clearTimeout(this.timer);
      if (this.viewer && this.pairing && document.visibilityState === "visible") {
        this.timer = window.setTimeout(() => void this.poll(), this.again ? 0 : this.busy ? TIMING.busyPollMs : TIMING.pollMs);
      }
    }
  }
  private get busy() { return this.asks.some((ask) => ["saving", "waiting", "taken"].includes(ask.state) && Date.now() - ask.at < TIMING.answerMs); }

  /** Matches what the server says about each request with what this computer asked. */
  private async settle(commands: Command[]) {
    const found = new Map(commands.map((one) => [one.id, one]));
    let moved = false;
    for (const ask of this.asks) {
      const now = found.get(ask.id);
      if (!now) {
        // Never arrived. A send that isn't on the server was not sent.
        if (ask.state === "saving" && Date.now() - ask.at > TIMING.requestMs * 2) { ask.state = "failed"; ask.answer = { ok: false, message: "Not sent. Try again." }; moved = true; }
        continue;
      }
      if (now.state === "taken" && Date.now() - Date.parse(now.stateAt) > TIMING.lostMs && !["failed", "done"].includes(ask.state)) {
        // The Mac picked it up and never answered, for example because it lost power.
        ask.state = "failed"; ask.answer = { ok: false, message: "Your Mac never confirmed this. Check the conversation before trying again." }; moved = true;
        continue;
      }
      if ((ask.state === "failed" && now.state === "taken") || ask.state === now.state || ["done", "canceled"].includes(ask.state)) continue;
      ask.state = now.state as Ask["state"];
      moved = true;
      if (now.state === "canceled" && ["send", "confirm"].includes(ask.type)) this.say("That reply was canceled before it was sent.");
      if (now.state === "done" && now.result && this.sealer) {
        ask.answer = await this.sealer.open<Answer>(`result:${ask.id}`, now.result).catch(() => ({ ok: false, message: "The Mac’s answer couldn’t be read. Check there." }));
        if (["mark", "pin", "note"].includes(ask.type) && !ask.answer.ok) this.say(ask.answer.message ?? "That didn’t save on your Mac.");
        if (ask.type === "stop") this.say(ask.answer.ok ? "Canceled. Nothing was sent." : ask.answer.message ?? "Couldn’t cancel. Check the conversation.");
        // A reply that went out is no longer a draft.
        if (["send", "confirm"].includes(ask.type) && ask.answer.ok) { delete this.drafts[ask.thread]; delete this.picks[ask.thread]; }
      }
    }
    if (moved) await this.saveLocal();
  }
  private async saveLocal() {
    if (!this.sealer || !this.pairing) return;
    const DAY = 86_400_000, keep = 50;
    this.asks = this.asks.filter((ask) => Date.now() - ask.at < 14 * DAY).slice(-keep);
    const generation = this.pairing.generation;
    await this.shelf.saveLocal(generation, await this.sealer.seal("local", { asks: this.asks, drafts: this.drafts, picks: this.picks })).catch(() => null);
  }

  /** Hands the Mac one request. The server gives it out once. */
  async ask(type: string, thread: Thread, more: Record<string, unknown> = {}): Promise<Ask> {
    const ask: Ask = { id: newId(), type, thread: thread.id, version: thread.updatedAt, at: Date.now(), state: "saving", ...(typeof more.body === "string" ? { body: more.body } : {}), ...(Array.isArray(more.files) ? { files: more.files as string[] } : {}) };
    this.asks.push(ask);
    await this.saveLocal();
    this.changed();
    try {
      if (!this.sealer || !this.pairing) throw new Error("not connected");
      const data = await this.sealer.seal(`command:${ask.id}`, { type, thread: thread.id, updatedAt: thread.updatedAt, at: new Date().toISOString(), ...more });
      const answer = await request<{ error?: string }>("/api/phone-link/commands", "POST", { id: ask.id, generation: this.pairing.generation, data });
      if (answer.status === CREATED) { if (ask.state === "saving") ask.state = "waiting"; }
      else { ask.state = "failed"; ask.answer = { ok: false, message: answer.data?.error ?? "Not sent. Try again." }; }
    } catch {
      this.offline = true;
      // A reply may have arrived even so. The next check of the server's list decides. The rest can simply be asked again.
      if (type !== "send" && type !== "confirm") { ask.state = "failed"; ask.answer = { ok: false, message: OFFLINE }; }
    }
    await this.saveLocal();
    this.changed();
    void this.poll();
    return ask;
  }
  /** Asks for a small change and says whether it was passed on. */
  async tell(type: string, thread: Thread, more: Record<string, unknown>, done = "") {
    const passed = (await this.ask(type, thread, more)).state !== "failed";
    if (!passed) this.say("That didn’t save. Check your connection and try again."); else if (done) this.say(done);
    return passed;
  }
  /** Waits for the Mac's answer to a request made on this screen. */
  async answer(ask: Ask): Promise<Answer> {
    const PAUSE = 300;
    while (Date.now() - ask.at < TIMING.answerMs) {
      if (["done", "failed", "canceled"].includes(ask.state)) return ask.answer ?? { ok: false, message: "Not sent. Try again." };
      await new Promise((done) => setTimeout(done, PAUSE));
    }
    return { ok: false, message: this.macAwake ? "Your Mac is taking a while. Try again in a moment." : "Your Mac is asleep or the app is closed there. Your draft is saved." };
  }
  /** Stops a reply. One the Mac hasn't picked up is taken back. After that, the Mac tells Codex to stop. */
  async cancel(thread: Thread) {
    const send = this.sendOf(thread);
    if (send?.state === "waiting") {
      try {
        const answer = await request<{ ok: boolean }>(`/api/phone-link/commands/${send.id}`, "DELETE");
        if (answer.status === OK && answer.data.ok) { send.state = "canceled"; await this.saveLocal(); this.changed(); return; }
      } catch { return this.say(OFFLINE); }
      if (send.type === "confirm") { this.say("Too late to cancel. Your Mac is already sending it."); return void this.poll(); }
    }
    if (this.stopping(thread)) return;
    const ask = await this.ask("stop", thread);
    if (ask.state === "failed") this.say("Couldn’t cancel. Check your connection and try again.");
  }
  /** True until the Mac says whether the cancel was in time. */
  stopping(thread: Thread) { return this.asks.some((ask) => ask.type === "stop" && ask.thread === thread.id && ask.version === thread.updatedAt && ["saving", "waiting", "taken"].includes(ask.state)); }

  /** The newest send for this version of the conversation. */
  sendOf(thread: Thread) { return [...this.asks].reverse().find((ask) => (ask.type === "send" || ask.type === "confirm") && ask.thread === thread.id && ask.version === thread.updatedAt); }
  draftOf(thread: Thread) {
    const mine = this.drafts[thread.id];
    return mine?.version === thread.updatedAt ? mine.body : thread.draft;
  }
  /** Marks of the files that go with the reply: the ones chosen here, or the ones the Mac has with the draft. */
  filesOf(thread: Thread) {
    const pick = this.picks[thread.id];
    return pick?.version === thread.updatedAt ? pick.files : thread.attach ?? [];
  }
  pick(thread: Thread, mark: string) {
    const now = this.filesOf(thread);
    this.picks[thread.id] = { version: thread.updatedAt, files: now.includes(mark) ? now.filter((one) => one !== mark) : [...now, mark] };
    this.changed();
    void this.saveLocal();
  }
  /** Lets the Mac show the same choice. The reply carries it either way. */
  savePick(thread: Thread) {
    const pick = this.picks[thread.id];
    if (pick?.version === thread.updatedAt) void this.ask("files", thread, { files: pick.files });
  }
  /** Words typed before the customer wrote again. */
  oldDraftOf(thread: Thread) {
    const mine = this.drafts[thread.id];
    return mine && mine.version !== thread.updatedAt ? mine.body : thread.stale;
  }
  write(thread: Thread, body: string) {
    this.drafts[thread.id] = { version: thread.updatedAt, body };
    this.changed();
    clearTimeout(this.draftTimers.get(thread.id));
    this.draftTimers.set(thread.id, window.setTimeout(() => void this.saveDraft(thread), TIMING.draftSaveMs));
  }
  private async saveDraft(thread: Thread) {
    this.draftTimers.delete(thread.id);
    const mine = this.drafts[thread.id];
    await this.saveLocal();
    if (!mine || mine.version !== thread.updatedAt) return;
    // Only the newest words matter, so an older save still waiting is taken back.
    for (const old of this.asks.filter((ask) => ask.type === "draft" && ask.thread === thread.id && ask.state === "waiting")) {
      await request(`/api/phone-link/commands/${old.id}`, "DELETE").catch(() => null);
      old.state = "canceled";
    }
    await this.ask("draft", thread, { body: mine.body });
  }
  /** Sends words typed while offline once the server answers again. */
  private async catchUp() {
    for (const thread of this.threads) {
      const mine = this.drafts[thread.id], last = [...this.asks].reverse().find((ask) => ask.thread === thread.id && ask.type === "draft" && ask.version === thread.updatedAt);
      if (!mine || mine.version !== thread.updatedAt || !["ready", "needs"].includes(thread.state) || this.draftTimers.has(thread.id)) continue;
      const send = this.sendOf(thread);
      if ((last && last.state !== "failed" && last.body === mine.body) || ["saving", "waiting", "taken"].includes(send?.state ?? "") || (send?.state === "done" && send.body === mine.body)) continue;
      this.asks = this.asks.filter((ask) => ask !== last || ask.state !== "failed");
      await this.saveDraft(thread);
    }
  }
  /** Hands an Etsy reply over right away. Cancel can still stop it until Send is pressed on Etsy. */
  async send(thread: Thread, body: string, files: string[]) {
    if (["saving", "waiting", "taken"].includes(this.sendOf(thread)?.state ?? "")) return;
    // The reply carries the newest words, so a draft save would only repeat them.
    clearTimeout(this.draftTimers.get(thread.id));
    this.draftTimers.delete(thread.id);
    await this.ask("send", thread, { body, files, seen: thread.attach });
  }

  async picture(file: FileRef): Promise<string> {
    const kept = this.pictures.get(file.id);
    if (kept) return kept;
    const loading = (async () => {
      const { sealer, pairing } = this;
      if (!sealer || !pairing) throw new Error("not connected");
      let sealed = await this.shelf.file(pairing.generation, file.id);
      if (!sealed) {
        const answer = await request<{ data: string }>(`/api/phone-link/files/${file.id}`);
        if (answer.status !== OK) throw new Error("missing");
        sealed = answer.data.data;
        await this.shelf.saveFile(pairing.generation, file.id, sealed).catch(() => null);
      }
      const plain = await sealer.openBytes(`file:${file.id}`, sealed);
      return URL.createObjectURL(new Blob([plain], { type: "image/jpeg" }));
    })();
    this.pictures.set(file.id, loading);
    loading.catch(() => this.pictures.delete(file.id));
    return loading;
  }

  // MARK: Orders

  async loadOrders() {
    clearTimeout(this.ordersTimer);
    if (!this.viewer || !this.can("orders")) return;
    const turn = this.turn, edits = this.edits;
    try {
      const answer = await request<Order[] | { items: Order[] }>(`/api/items?fields=${ORDER_FIELDS}`);
      if (turn !== this.turn) return;
      if (answer.status === UNAUTHORIZED) return void this.checkMember();
      const list = Array.isArray(answer.data) ? answer.data : answer.data?.items;
      // An answer from before a change made here would undo it on screen.
      if (answer.status === OK && Array.isArray(list) && edits === this.edits) this.orders = list;
      this.offline = answer.status >= 500;
    } catch { if (turn === this.turn) this.offline = true; }
    this.changed();
    if (document.visibilityState === "visible" && this.viewer) this.ordersTimer = window.setTimeout(() => void this.loadOrders(), TIMING.ordersMs);
  }
  async loadDone(search = "") {
    const turn = this.turn;
    const query = `status=Done&includeDone=true&limit=${LIMITS.ordersShown}&fields=${ORDER_FIELDS}${search ? `&search=${encodeURIComponent(search)}` : ""}`;
    const answer = await request<Order[] | { items: Order[] }>(`/api/items?${query}`).catch(() => null);
    if (turn !== this.turn) return;
    const list = Array.isArray(answer?.data) ? answer.data : answer?.data?.items;
    if (answer?.status === OK && list) this.done = list; else this.say(OFFLINE);
    this.changed();
  }
  order(id: string) { return this.orders?.find((one) => one.id === id) ?? this.done?.find((one) => one.id === id); }
  private place(next: Order) {
    const swap = (list: Order[] | null) => list?.map((one) => (one.id === next.id ? next : one)) ?? null;
    if (this.orders && !this.orders.some((one) => one.id === next.id)) this.orders = [...this.orders, next];
    this.orders = swap(this.orders);
    if (next.status === "Done" && this.done && !this.done.some((one) => one.id === next.id)) this.done = [next, ...this.done];
    this.done = swap(this.done)?.filter((one) => one.status === "Done") ?? null;
    this.changed();
  }
  /** Returns what went wrong, if anything. The same id is used again on a retry, so an order is never added twice. */
  async addOrder(id: string, fields: Changes): Promise<string> {
    const failed = "Couldn’t add the order. Your entries are still here. Try again.";
    try {
      const found = await request<Order[]>(`/api/items?ids=${id}&includeDone=true`);
      if (found.status !== OK) return failed;
      if (found.data?.[0]) { this.place(found.data[0]); return ""; }
      const order = { painted: "", backboard: "", glued: "", packaging: "", boxes: "", notes: "", labels: "", ...fields, id, status: "New", visible: true, deleted: false, isScheduled: false,
        createdAt: Date.now(), index: this.orders?.filter((one) => one.status === "New").length ?? 0 };
      const answer = await request<Order & { error?: string }>("/api/items", "POST", order);
      if (answer.status !== OK) return answer.data?.error ?? failed;
      this.edits++;
      this.place({ ...order, ...answer.data });
      // The same text to the team that the website sends for a new order.
      const text = (value: unknown) => String(value ?? "");
      void request("/api/notifications", "POST", { customerName: text(fields.customerName).replace(/^\[(EW|WF|SH)\]\s*/, ""), size: text(fields.size), design: text(fields.design) }).catch(() => null);
      return "";
    } catch { return failed; }
  }
  /** Shows the change at once, then saves it. Puts it back when the save is refused. */
  async change(order: Order, changes: Changes): Promise<boolean> {
    const before = this.order(order.id) ?? order;
    const patch = patchFor(before, changes);
    if (!Object.keys(patch.updates).length) return true;
    this.edits++;
    this.place({ ...before, ...patch.updates });
    let ok = false;
    try {
      const answer = await request<{ item?: Order; error?: string }>("/api/items", "PATCH", patch);
      ok = answer.status === OK;
      if (ok) this.place({ ...before, ...patch.updates, ...answer.data?.item });
      else {
        this.place({ ...before, ...(answer.status === CONFLICT ? answer.data?.item : {}) });
        this.say(answer.status === CONFLICT ? "Someone else just changed this order. Check it and try again." : answer.data?.error ?? "Couldn’t save that. Try again.");
      }
    } catch { this.place(before); this.say("Couldn’t save that. Check your connection."); }
    this.edits++;
    void this.loadOrders();
    return ok;
  }
}
export const store = new Store();
export { dueKey, fromBase64, toBase64 };

/** Adds a saved reply above the sign-off, as the Mac app does. */
export function mergeReply(text: string, draft: string, name: string) {
  const words = text.replace(/\[first name\]/gi, name.split(" ")[0] || "there").trim(), body = draft.trim();
  if (!body) return words;
  const end = SIGN_OFF.exec(body)?.[1];
  if (!end) return `${body}\n\n${words}`;
  return [body.slice(0, -end.length).trim(), words, end].filter(Boolean).join("\n\n");
}
/** A blank the draft still has, such as [ship date]. */
export const gapIn = (text: string) => /\[[^[\]\n]{2,80}\]/.exec(text)?.[0] ?? "";
