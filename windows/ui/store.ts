import { SIGN_OFF, TIMING } from "./config.ts";
import { forgetSite, news, request, secrets, type News } from "./native.ts";
import type { DeskCommand, DeskExtras, DeskItem, ThreadExtras } from "./desk-types.ts";
import { Model } from "./model.ts";
import { newId, readPairing, Sealer, type Pairing } from "./seal.ts";
import { Shelf } from "./shelf.ts";

export type Viewer = { kind: string; id?: string; name?: string; username?: string; role?: string; areas?: string[] };
export type Line = { id: string; us: boolean; body: string; at: string; /** Marks of the files that came with it. */ files?: string[] };
/** The Mac sends every file as a picture. A PDF arrives as its pages, one under the other. */
export type FileRef = { id: string; name: string; kind: "image" | "pdf"; /** The Mac's own mark for it. */ mark: string };
export type Thread = ThreadExtras & {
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
export type Desk = DeskExtras & { type: "desk"; gmail: boolean; savedReplies: { id: string; title: string; text: string }[]; troubles: string[] };
type Item = Thread | Desk | DeskItem;
type Row = { id: string; rev: number; data: string | null };
type Command = { id: string; state: string; at: string; stateAt: string; result: string | null };
export type Answer = { ok: boolean; message?: string; reply?: string; recipient?: string; subject?: string; token?: string; state?: string };
/** Something asked of the Mac, remembered on this computer until it is settled. */
export type Ask = { id: string; type: string; thread: string; version: string; body?: string; files?: string[]; at: number; state: "saving" | "waiting" | "taken" | "done" | "canceled" | "failed"; answer?: Answer };

/** The Mac's sections, as People and access names them. */
export type MacPart = "today" | "inbox" | "tasks" | "custom";
const PARTS: MacPart[] = ["today", "inbox", "tasks", "custom"];
const partsOf = (viewer: Viewer | null) => PARTS.filter((part) => viewer?.role === "admin" || !!viewer?.areas?.includes(`mac-${part}`));
const KEY = "pairing", MEMBER = "member";
const OK = 200, CREATED = 201, UNAUTHORIZED = 401, FORBIDDEN = 403;
const OFFLINE = "Can’t reach Everwood. Check your connection.";
const same = (a: string[], b: string[]) => a.length === b.length && a.every((one) => b.includes(one));
const read = <T>(name: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(name) ?? "") as T; } catch { return fallback; } };
const write = (name: string, value: unknown) => localStorage.setItem(name, JSON.stringify(value));

class Store extends Model {
  /** Set by nav.ts: forgets what every screen kept. */
  onSignOut: () => void = () => {};
  onSignIn: () => void = () => {};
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
  notice = "";

  private pairing: Pairing | null = null;
  private sealer: Sealer | null = null;
  private shelf = new Shelf();
  private rev = 0;
  private polling = false;
  private again = false;
  private timer = 0;
  private noticeTimer = 0;
  private draftTimers = new Map<string, number>();
  private pictures = new Map<string, Promise<string>>();
  /** Goes up at sign-out, so a late answer never lands in the next person's app. */
  private turn = 0;

  say(text: string) {
    this.notice = this.words(text);
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => { this.notice = ""; this.changed(); }, TIMING.noticeMs);
    this.changed();
  }

  get isAdmin() { return this.viewer?.role === "admin"; }
  can(area: string) { return this.isAdmin || !!this.viewer?.areas?.includes(area); }
  /** Whether a section kept on the Mac is on for this login. */
  sees(part: MacPart) { return partsOf(this.viewer).includes(part); }
  get usesMac() { return partsOf(this.viewer).length > 0; }
  /** Answering customers is its own switch. */
  get canSend() { return this.isAdmin || (this.sees("inbox") && !!this.viewer?.areas?.includes("mac-send")); }
  /** An employee reads from the owner's Mac, not their own. */
  words(text: string) { return this.isAdmin ? text : text.replaceAll("your Mac", "the shop’s Mac").replaceAll("Your Mac", "The shop’s Mac"); }
  get macAwake() { return Date.now() - this.macSeenAt < TIMING.macAwakeMs; }

  async start() {
    try {
      if (this.usesMac) await this.openPairing(await secrets.read(KEY));
    } catch { this.say("Couldn’t read this computer’s saved key. Connect it to your Mac again."); }
    // Someone who signed in to an older version stays signed in.
    if (!this.viewer) await this.resume();
    this.ready = true;
    this.changed();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") this.wake(); });
    news.onToken(() => void this.checkNews());
    if (this.viewer) { this.onSignIn(); this.wake(); }
    // A computer that is never touched still hears about a change to its login.
    setInterval(() => { if (this.viewer && document.visibilityState === "visible") void this.checkMember(); }, TIMING.memberMs);
  }
  wake() {
    if (!this.viewer) return;
    void this.checkMember();
    void this.checkNews();
    void this.poll();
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
  private remember(viewer: Viewer) { const fresh = this.viewer?.id !== viewer.id; this.viewer = viewer; write(MEMBER, viewer); this.changed(); if (fresh) this.onSignIn(); }
  private async checkMember() {
    const turn = this.turn;
    try {
      const me = await request<{ viewer: Viewer }>("/api/me");
      if (turn !== this.turn) return;
      if (me.status === UNAUTHORIZED) return void this.signOut(true);
      if (me.status !== OK || !me.data?.viewer) return;
      if (me.data.viewer.kind !== "account") return void this.signOut(true);
      const before = this.viewer, had = partsOf(before);
      this.remember(me.data.viewer);
      const lost = had.filter((part) => !this.sees(part));
      // An admin's key opens everything, so a change of role starts over. So does having nothing left.
      if (before?.role !== this.viewer?.role || (lost.length && !this.usesMac)) await this.dropInbox();
      else if (lost.length) await this.forget(lost);
    } catch { /* The screens already show that the app is offline. */ }
  }
  async signOut(expired = false) {
    this.turn++;
    clearTimeout(this.timer);
    this.viewer = null;
    this.onSignOut();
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
      if (answer.status !== OK) return answer.status === FORBIDDEN ? "This login has none of your Mac’s sections. An admin can turn them on in People and access." : OFFLINE;
      if (!answer.data.generation) return this.isAdmin ? "Sign in here with the same account as on your Mac, then try again." : "This login isn’t set up yet. On the admin’s Mac, open People and access and press Connect their computer.";
      if (answer.data.generation !== pairing.generation) return this.isAdmin ? "That code is no longer in use. Show a new one on your Mac." : "That code isn’t for this login, or it was replaced. Ask for a new one.";
      await this.dropInbox();
      await secrets.save(KEY, JSON.stringify(pairing));
      await this.openPairing(JSON.stringify(pairing));
      this.changed();
      await this.poll();
      void this.allowNews();
      return "";
    } catch { return OFFLINE; }
  }
  /** Removes what a switched-off section left here. Its items go right away, before the server says so. */
  private async forget(parts: MacPart[]) {
    const TYPES: Record<MacPart, string[]> = { today: ["today"], inbox: ["thread", "desk"], tasks: ["tasks"], custom: ["custom", "custom-desk"] }, gone = parts.flatMap((part) => TYPES[part]);
    const ids = [...this.items].filter(([, one]) => gone.includes(one.type)).map(([id]) => id);
    if (parts.includes("inbox")) {
      for (const timer of this.draftTimers.values()) clearTimeout(timer);
      this.draftTimers.clear();
      this.asks = []; this.drafts = {}; this.picks = {};
      await this.saveLocal();
    }
    await this.take(ids.map((id) => ({ id, rev: this.rev, data: null })));
    for (const picture of this.pictures.values()) void picture.then(URL.revokeObjectURL, () => null);
    this.pictures.clear();
    // Files don't say which section they came from. The ones still allowed load again.
    await this.shelf.forget(ids).catch(() => null);
    this.changed();
  }
  async dropInbox() {
    this.pairing = null; this.sealer = null; this.paired = false; this.unpaired = false; this.loaded = false;
    this.threads = []; this.desk = null; this.items = new Map(); this.asks = []; this.drafts = {}; this.picks = {}; this.rev = 0; this.macSeenAt = 0;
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
  async allowNews() { if (!this.sees("inbox")) return; await this.signUp(await news.allow().catch(() => this.news)); }
  async refuseNews() { await this.signUp(await news.refuse()); }
  async checkNews() { if (this.paired && this.sees("inbox")) await this.signUp(await news.state().catch(() => this.news)); }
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
      try { byItem.set(row.id, await sealer.open<Item>(`item:${row.id}`, row.data)); }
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
  private items = new Map<string, Item>();
  /** What the Mac shares besides conversations. Empty with a Mac app from before it shared these. */
  shared<Type extends DeskItem["type"]>(type: Type) { return [...this.items.values()].filter((one): one is Extract<DeskItem, { type: Type }> => one.type === type); }


  async poll() {
    if (!this.usesMac || !this.pairing || !this.sealer) return;
    if (this.polling) { this.again = true; return; }
    this.polling = true;
    this.again = false;
    clearTimeout(this.timer);
    const pairing = this.pairing, turn = this.turn;
    try {
      const answer = await request<{ generation: string | null; rev: number; macSeenAt: string | null; newsAt?: string | null; areas?: string[]; items: Row[]; commands: Command[] }>(`/api/phone-link?since=${this.rev}`);
      if (turn !== this.turn || pairing !== this.pairing) return;
      if (answer.status === UNAUTHORIZED) return void this.signOut(true);
      // This login lost its last section, or an employee's changed: the account says what is left.
      if (answer.status === FORBIDDEN) return void this.checkMember();
      if (answer.status !== OK || !answer.data) throw new Error("unavailable");
      const parts = answer.data.areas?.filter((area) => area.startsWith("mac-")), mine = this.viewer?.areas?.filter((area) => area.startsWith("mac-")) ?? [];
      if (parts && (parts.some((area) => !mine.includes(area)) || PARTS.some((part) => mine.includes(`mac-${part}`) && !parts.includes(`mac-${part}`)))) void this.checkMember();
      this.offline = false;
      if (answer.data.generation !== pairing.generation) {
        // The owner disconnected this computer, so an employee keeps nothing here.
        if (!this.isAdmin) await this.dropInbox();
        this.unpaired = true; this.changed(); return;
      }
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
      if (this.news.state === "on" && this.sees("inbox") && document.visibilityState === "visible") await news.saw(answer.data.newsAt ?? "", !this.pushed).catch(() => null);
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

  /** Hands the Mac one request about a conversation. The server gives it out once. */
  ask(type: string, thread: Thread, more: Record<string, unknown> = {}): Promise<Ask> {
    return this.post({ id: newId(), type, thread: thread.id, version: thread.updatedAt, at: Date.now(), state: "saving", ...(typeof more.body === "string" ? { body: more.body } : {}), ...(Array.isArray(more.files) ? { files: more.files as string[] } : {}) },
      { type, thread: thread.id, updatedAt: thread.updatedAt, ...more });
  }
  /** Asks for anything else the Mac does. Says what went wrong unless `quiet`. Never sent a second time by itself. */
  async command(command: DeskCommand, quiet = false): Promise<Answer> {
    const ask = await this.post({ id: newId(), type: command.type, thread: "thread" in command ? command.thread : "", version: "updatedAt" in command ? command.updatedAt : "", at: Date.now(), state: "saving" }, command);
    const answer = await this.answer(ask);
    if (!answer.ok && !quiet) this.say(answer.message ?? "That didn’t save on your Mac.");
    return answer;
  }
  /** Whether a request of this kind is still on its way. */
  waitingFor(type: string, thread = "") { return this.asks.some((ask) => ask.type === type && ask.thread === thread && ["saving", "waiting", "taken"].includes(ask.state) && Date.now() - ask.at < TIMING.answerMs); }
  private async post(ask: Ask, payload: object): Promise<Ask> {
    const { type } = ask;
    this.asks.push(ask);
    await this.saveLocal();
    this.changed();
    try {
      if (!this.sealer || !this.pairing) throw new Error("not connected");
      const data = await this.sealer.seal(`command:${ask.id}`, { ...payload, at: new Date().toISOString() });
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
      if (["done", "failed", "canceled"].includes(ask.state)) return ask.answer?.message ? { ...ask.answer, message: this.words(ask.answer.message) } : ask.answer ?? { ok: false, message: "Not sent. Try again." };
      await new Promise((done) => setTimeout(done, PAUSE));
    }
    return { ok: false, message: this.words(this.macAwake ? "Your Mac is taking a while. Try again in a moment." : "Your Mac is asleep or the app is closed there. It gets this when it wakes.") };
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
  /** Back to the saved draft and its files. */
  reset(thread: Thread) {
    clearTimeout(this.draftTimers.get(thread.id)); this.draftTimers.delete(thread.id);
    delete this.drafts[thread.id]; delete this.picks[thread.id];
    this.changed(); void this.saveLocal();
    if (thread.edited !== undefined) void this.command({ type: "reset", thread: thread.id, updatedAt: thread.updatedAt });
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
    if (!this.sees("inbox")) return;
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
}
export const store = new Store();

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
