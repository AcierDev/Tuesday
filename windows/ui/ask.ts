// Ask Dashboard: automatic checks on open orders, and a search over orders and saved Etsy reviews. The same rules as the Mac app (Ask.swift).
import { board } from "./board.ts";
import { dated, stamped } from "./calendar.ts";
import { SITE } from "./config.ts";
import { Model } from "./model.ts";
import { send } from "./native.ts";
import { atSignOut, nav, ordersScreen, type Section } from "./nav.ts";
import { store } from "./store.ts";

type Source = { label: string; href: string };
/** One thing Ask Dashboard found: an order, a saved Etsy review, a conversation or a change. */
export type AskResult = { kind: string; key: string; title: string; detail: string; facts: string[]; uncertainty: string[]; sources: Source[]; orderId?: string | null; orderIds?: string[] | null; observedAt?: string | null; observedPrecision?: string | null;
  messages?: { id: string; sentAt: string; sender: string; text: string }[] | null; agreements?: { status: string; text: string }[] | null; rule?: string | null; severity?: string | null };
export type AskChat = { threadId: string; buyerName: string; checkedAt: string; orderIds: string[]; historyComplete: boolean; summary?: { text: string; highlights: string[]; nextAction?: string | null; evidence: { sender: string; text: string }[] } | null };
export type AskScan = { status: string; checkedAt: string; issues: AskResult[]; orderIssues?: AskResult[] | null; customerChats?: AskChat[] | null; totalIssues: number; monitor?: { stale: boolean; lastSuccessAt?: string | null } | null };
type AskAnswer = { summary: string; results: AskResult[]; totalMatches: number; freshness?: { ordersCheckedAt?: string | null } | null; limitations?: string[] | null };

export const ETSY_INBOX = "https://www.etsy.com/messages";
/** Only real Etsy conversation addresses count. */
export function etsyAddress(text: string) {
  if (!URL.canParse(text)) return "";
  const url = new URL(text), host = url.hostname;
  return url.protocol === "https:" && !url.username && !url.password && !url.port && (host === "etsy.com" || host.endsWith(".etsy.com")) && url.pathname.startsWith("/messages") ? url.href : "";
}
export const chatLink = (chat: AskChat) => etsyAddress(`${ETSY_INBOX}/${chat.threadId}`) || ETSY_INBOX;
/** The customer's Etsy conversation, else the Etsy inbox. */
export function etsyLink(result: AskResult) {
  const links = result.sources.map((one) => etsyAddress(one.href)).filter(Boolean);
  return links.find((one) => new URL(one).pathname.split("/").filter(Boolean).length === 2) ?? links[0] ?? "";
}
/** Links into the dashboard open its website. */
export function addressOf(href: string) {
  if (href.startsWith("/") && !href.startsWith("//")) return SITE + href;
  return URL.canParse(href) && new URL(href).protocol === "https:" && !new URL(href).username ? href : "";
}
/** Links besides the Etsy conversation, which has its own button. */
export const linksOf = (result: AskResult) => result.sources.filter((one) => etsyAddress(one.href) !== etsyLink(result) && !(result.orderId && one.href === "/orders") && !!addressOf(one.href));
export const dayOf = (value: string, only = false) => (only ? dated(value.slice(0, 10)) : Number.isNaN(Date.parse(value)) ? value : stamped(value));
/** When it was seen, such as "Reviewed: Dec 20, 2026". */
export const observedOf = (result: AskResult) => (result.kind === "order" ? "" : (result.kind === "activity" ? "Changed: " : "Reviewed: ") + (result.observedAt ? dayOf(result.observedAt, result.observedPrecision === "date") : "Unavailable"));
export const ruleName = (result: AskResult) => (result.rule ? { overdue: "Overdue", "requirements-check": "Check requirements" }[result.rule] ?? "Review" : "");
const ordersOf = (result: AskResult) => [...(result.orderId ? [result.orderId] : []), ...(result.orderIds ?? [])];

/** Leaves out anything that is only about finished orders. */
export const activeResults = (results: AskResult[], finished: Set<string>) => results.filter((one) => { const ids = ordersOf(one); return !ids.length || ids.some((id) => !finished.has(id)); });
export function totalOf(scan: AskScan, finished: Set<string>) { const left = activeResults(scan.issues, finished).length; return Math.max(left, scan.totalIssues - (scan.issues.length - left)); }
/** The number on the button. A question mark means not everything could be checked. */
export function badgeOf(scan: AskScan, finished: Set<string>) { const count = totalOf(scan, finished); return scan.status === "unavailable" || (scan.status === "partial" && !count) ? "?" : String(count); }
export const issuesFor = (scan: AskScan | null, order: string) => (scan ? (scan.orderIssues ?? scan.issues).filter((one) => ordersOf(one).includes(order)) : []);
export const chatsFor = (scan: AskScan | null, order: string) => (scan?.customerChats ?? []).filter((one) => one.orderIds.includes(order));
const GAPS = /incomplete|truncated|(?:exceed|reached).*limit|(?:orders|activity|review|messages?|snapshots?).*unavailable/i;
/** Says so when some records could not be looked at. */
export const warningOf = (answer: AskAnswer) => (answer.freshness && !answer.freshness.ordersCheckedAt ? "Current orders could not be checked." : (answer.limitations ?? []).some((one) => GAPS.test(one)) ? "Some orders or messages could not be checked." : "");

export type Turn = { id: string; question: string; answer?: AskAnswer; problem?: string };
const LIMIT = { question: 600, turns: 20 }, CHECK_MS = 60_000;
const PATHS: Record<Section, string> = { Orders: "/orders", Planner: "/production-planning", Calendar: "/calendar", Stats: "/stats", Print: "/print", Shared: "/shared", "People and access": "/accounts", "Deleted orders": "/deleted", "Quick label": "/quick-label", "Setup utility": "/setup-utility", Calculator: "/calculator", "Shipping and Etsy settings": "/settings" };

class AskDesk extends Model {
  scan: AskScan | null = null;
  /** The last check failed, so what shows is from before. */
  stale = false;
  checking = false;
  turns: Turn[] = [];
  searching = false;
  open = false;
  /** Orders with something to review, and orders with a saved chat. */
  flagged = new Set<string>();
  chatted = new Set<string>();
  private checked = 0;
  /** Goes up at sign-out, so a late answer never reaches the next person. */
  private visit = 0;
  get allowed() { return !!store.viewer && store.can("ask"); }
  toggle(open: boolean) { this.open = open; this.changed(); }
  /** Runs after each board check. */
  follow() { if (Date.now() - this.checked >= CHECK_MS) void this.check(); }
  async check() {
    if (!this.allowed || this.checking) return;
    this.checking = true; this.checked = Date.now(); this.changed();
    const visit = this.visit, { status, data } = await send<AskScan>("/api/ask-tuesday/scan");
    if (visit !== this.visit) return;
    this.checking = false;
    this.stale = status !== 200 || !Array.isArray(data?.issues);
    if (!this.stale && JSON.stringify(data) !== JSON.stringify(this.scan)) {
      this.scan = data!;
      this.flagged = new Set((data!.orderIssues ?? data!.issues).flatMap(ordersOf)); this.chatted = new Set((data!.customerChats ?? []).flatMap((one) => one.orderIds));
    }
    this.changed();
  }
  async ask(typed: string) {
    const question = typed.trim().slice(0, LIMIT.question);
    if (!question || this.searching) return;
    this.searching = true;
    const turn: Turn = { id: crypto.randomUUID(), question }, visit = this.visit, section = nav.section ?? "Orders";
    this.turns = [...this.turns, turn].slice(-LIMIT.turns);
    this.changed();
    const { status, data } = await send<AskAnswer & { error?: string }>("/api/ask-tuesday", { method: "POST", json: { question, page: section === "Stats" ? (nav.stats === "/stats" ? "/stats/overview" : nav.stats) : PATHS[section], ...(section === "Orders" ? { orderSearch: ordersScreen.search.slice(0, LIMIT.question) } : {}) } });
    if (visit !== this.visit) return;
    this.searching = false;
    const next: Turn = status === 200 && Array.isArray(data?.results) ? { ...turn, answer: data } : { ...turn, problem: data?.error ?? "Records couldn’t be checked. Try again." };
    this.turns = this.turns.map((one) => (one.id === turn.id ? next : one));
    this.changed();
  }
  clear() { this.visit++; this.checked = 0; Object.assign(this, { scan: null, stale: false, checking: false, searching: false, turns: [], open: false, flagged: new Set(), chatted: new Set() }); this.changed(); }
}
export const askDesk = new AskDesk();
board.follow(() => askDesk.follow());
atSignOut(() => askDesk.clear());
