// What the screens ask of the Windows part (main.cjs, through preload.cjs).
type Box = { x: number; y: number; width: number; height: number };
interface Bridge {
  readSecret(name: string): Promise<string | null>;
  saveSecret(name: string, value: string): Promise<void>;
  removeSecret(name: string): Promise<void>;
  request(path: string, method: string, body?: string): Promise<{ status: number; text: string }>;
  showPage(path: string, box: Box): Promise<void>;
  hidePage(): Promise<void>;
  reloadPage(): Promise<void>;
  /** Goes back inside the page. False when it is at its start. */
  pageBack(): Promise<boolean>;
  /** Removes the sign-in and everything dashboard pages kept. */
  forgetSite(): Promise<void>;
  openLink(url: string): Promise<void>;
  /** Shows a Windows alert when this is newer than the last message seen and the app isn't in front. */
  sawNews(at: string): Promise<void>;
  installUpdate(): Promise<void>;
  onUpdate(heard: (version: string) => void): void;
  /** The site no longer accepts the sign-in. */
  onExpired(heard: () => void): void;
}
declare global { interface Window { everwood: Bridge } }
const bridge = window.everwood;

export const secrets = {
  read: (name: string) => bridge.readSecret(name),
  save: (name: string, value: string) => bridge.saveSecret(name, value),
  remove: (name: string) => bridge.removeSecret(name),
};
export const page = {
  show: (path: string, { x, y, width, height }: DOMRect) => bridge.showPage(path, { x, y, width, height }),
  hide: () => bridge.hidePage(),
  reload: () => bridge.reloadPage(),
  back: () => bridge.pageBack(),
};
export const updates = { install: () => bridge.installUpdate(), onReady: (heard: (version: string) => void) => bridge.onUpdate(heard) };
export const onExpired = (heard: () => void) => bridge.onExpired(heard);
export const forgetSite = () => bridge.forgetSite();
export function openLink(url: string) { if (/^https:\/\//.test(url)) void bridge.openLink(url); }

export type News = { state: "ask" | "on" | "off"; token: string; test: boolean };
const ON: News = { state: "on", token: "", test: false };
export const news = {
  state: () => Promise.resolve(ON),
  allow: () => Promise.resolve(ON),
  saw: (at: string, _check: boolean) => bridge.sawNews(at),
  stop: () => Promise.resolve(),
  onToken: (_heard: () => void) => {},
};

export type Reply<T> = { status: number; data: T };
export async function request<T>(path: string, method = "GET", body?: unknown): Promise<Reply<T>> {
  const answer = await bridge.request(path, method, body === undefined ? undefined : JSON.stringify(body));
  return { status: answer.status, data: parse(answer.text) };
}
const parse = (text: string) => { try { return JSON.parse(text); } catch { return null; } };
