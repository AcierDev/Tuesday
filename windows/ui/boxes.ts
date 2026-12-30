// Requests to the owner's Box Making chat, and what it answered (BoxSize.swift and BoxNews.swift).
import { TIMING } from "./config.ts";
import { notify, send } from "./native.ts";
import { MAX_CUSTOM } from "./orders.ts";
import { Model } from "./model.ts";
import { store } from "./store.ts";

/** done: the plan is ready. Nothing was ordered or cut. question: the owner has to answer first. */
export type BoxResult = { kind: "done" | "question"; text: string; sheets: number | null; buy: string; picture: boolean; at: string };
export type BoxRequest = { id: string; size: string; text: string; by: string; byId: string; state: string; at: string; quantity: number; result?: BoxResult };
export const BOXES = "/api/box-requests", BOX_TAG = "boxes";
export const boxCount = (count: number) => `${count} box${count === 1 ? "" : "es"}`;

/** A measurement as the shop writes it: ".50" is "0.5". Null when it isn't one. */
function measure(typed: string) {
  const value = typed.trim();
  return value.length <= MAX_CUSTOM && /^(?:\d*\.)?\d+$/.test(value) && /[1-9]/.test(value) ? value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "").replace(/^0+/, "").replace(/^\./, "0.") : null;
}
/** The size as the chat reads it: "20 x 12" for artwork, "Box L10 W10 H5 in" for a finished box. */
export function boxSize(width: string, height: string, length?: string) {
  const [w, h, l] = [measure(width), measure(height), length === undefined ? "" : measure(length)];
  if (!w || !h || l === null) return null;
  const size = l ? `Box L${l} W${w} H${h} in` : `${w} x ${h}`;
  return size.length <= MAX_CUSTOM ? size : null;
}

type Told = Record<string, string>;
/** Results this login should hear about. On the first look nothing is new. */
export function boxNews(requests: BoxRequest[], told: Told | null, viewer: { id?: string; role?: string }) {
  const answered = requests.filter((one) => one.result);
  return {
    told: Object.fromEntries(answered.map((one) => [one.id, one.result!.at])) as Told,
    news: !told ? [] : answered.filter((one) => told[one.id] !== one.result!.at && (viewer.role === "admin" || (one.byId === viewer.id && one.result!.kind === "done"))),
  };
}
/** Results nobody has looked at yet, for the dot on Request Boxes. */
class Unread extends Model {
  ids = new Set<string>();
  open = false;
  add(id: string) { if (!this.open) { this.ids.add(id); this.changed(); } }
  seen() { if (this.ids.size) { this.ids.clear(); this.changed(); } }
}
export const unreadBoxes = new Unread();
let looking = false;
/** Also runs at sign-in, so what is already answered counts as old from then on. */
export async function lookForBoxes() {
  const viewer = store.viewer;
  if (looking || !viewer?.id || !store.can("request-boxes")) return;
  looking = true;
  const { status, data } = await send<{ requests: BoxRequest[] }>(BOXES).finally(() => { looking = false; });
  if (status !== 200 || !Array.isArray(data?.requests) || store.viewer?.id !== viewer.id) return;
  const key = `box-results-${viewer.id}`, saved = localStorage.getItem(key), { told, news } = boxNews(data.requests, saved ? JSON.parse(saved) as Told : null, viewer);
  // Saved first, so a computer that stops here stays quiet instead of repeating itself.
  localStorage.setItem(key, JSON.stringify(told));
  for (const one of news) unreadBoxes.add(one.id);
  for (const one of news) void notify(one.result!.kind === "question" ? "Box Making has a question" : one.byId === viewer.id ? "Your box plan is ready" : `${one.by}’s box plan is ready`, `${boxCount(one.quantity)} · ${one.size}`, BOX_TAG);
}
export function watchBoxes() { setInterval(() => void lookForBoxes(), TIMING.boxesMs); }
