// What the screens ask of the Windows part (main.cjs, through preload.cjs).
type Box = { x: number; y: number; width: number; height: number };
type Options = { type?: string; bearer?: string; binary?: boolean };
interface Bridge {
  readSecret(name: string): Promise<string | null>;
  saveSecret(name: string, value: string): Promise<void>;
  removeSecret(name: string): Promise<void>;
  request(path: string, method: string, body?: string | Uint8Array, options?: Options): Promise<{ status: number; text: string; bytes?: Uint8Array }>;
  /** Tells about changes to orders as they happen. */
  listen(on: boolean): Promise<void>;
  onChanges(heard: () => void): void;
  showPage(path: string, box: Box): Promise<void>;
  hidePage(): Promise<void>;
  reloadPage(): Promise<void>;
  /** Goes back inside the page. False when it is at its start. */
  pageBack(): Promise<boolean>;
  /** Removes the sign-in and everything dashboard pages kept. */
  forgetSite(): Promise<void>;
  openLink(url: string): Promise<void>;
  copy(text: string): Promise<void>;
  /** Asks where to save, then saves. False when the person changed their mind. */
  saveFile(name: string, bytes: Uint8Array): Promise<boolean>;
  /** Prints a page of HTML. Sizes are in points, 72 to an inch. */
  print(html: string, paper: { width: number; height: number; margin: number; own?: boolean }): Promise<void>;
  notify(alert: { title: string; body: string; tag: string }): Promise<void>;
  /** The person pressed an alert. */
  onAlert(heard: (tag: string) => void): void;
  /** Something chosen from the app's menu or its keys, such as "new-task". */
  onMenu(heard: (name: string) => void): void;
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
export const onMenu = (heard: (name: string) => void) => bridge.onMenu(heard);
export const onAlert = (heard: (tag: string) => void) => bridge.onAlert(heard);
export const notify = (title: string, body: string, tag = "") => bridge.notify({ title, body, tag });
export const forgetSite = () => bridge.forgetSite();
export const orderChanges = { listen: (on: boolean) => bridge.listen(on), heard: (action: () => void) => bridge.onChanges(action) };
/** The shop's table saw, on its own network, is the only plain address that opens. */
export const SAW = "http://192.168.1.228";
export function openLink(url: string) { if (/^(https:\/\/|mailto:)/.test(url) || url === SAW) void bridge.openLink(url); }
export const copy = (text: string) => void bridge.copy(text);
export const saveFile = (name: string, bytes: Uint8Array) => bridge.saveFile(name, bytes);
export const printPage = (html: string, paper: { width: number; height: number; margin: number; /** Use the paper the printer is set to, whatever size that is. */ own?: boolean }) => bridge.print(html, paper);

export type News = { state: "ask" | "on" | "off"; token: string; test: boolean };
const ON: News = { state: "on", token: "", test: false };
const QUIET = "no-alerts", OFF: News = { state: "off", token: "", test: false };
export const news = {
  state: () => Promise.resolve(localStorage.getItem(QUIET) ? OFF : ON),
  allow: () => { localStorage.removeItem(QUIET); return Promise.resolve(ON); },
  /** The person turned alerts off on this computer. */
  refuse: () => { localStorage.setItem(QUIET, "1"); return Promise.resolve(OFF); },
  saw: (at: string, _check: boolean) => (localStorage.getItem(QUIET) ? Promise.resolve() : bridge.sawNews(at)),
  stop: () => Promise.resolve(),
  onToken: (_heard: () => void) => {},
};

const parse = (text: string) => { try { return JSON.parse(text); } catch { return null; } };
export type Reply<T> = { status: number; data: T };
/** Throws when the server can't be reached. */
export async function request<T>(path: string, method = "GET", body?: unknown): Promise<Reply<T>> {
  const answer = await bridge.request(path, method, body === undefined ? undefined : JSON.stringify(body));
  return { status: answer.status, data: parse(answer.text) };
}
type Ask = { method?: string; query?: Record<string, string>; /** Sent as JSON. */ json?: unknown; /** Sent as it is, with its type. */ body?: string | Uint8Array; type?: string; bearer?: string };
const address = (path: string, query?: Record<string, string>) => (query && Object.keys(query).length ? `${path}?${new URLSearchParams(query)}` : path);
/** One request with the person's sign-in. Never throws: the status is 0 when the server can't be reached. */
export async function send<T>(path: string, { method = "GET", query, json, body, type, bearer }: Ask = {}): Promise<{ status: number; ok: boolean; data: T | null }> {
  try {
    const answer = await bridge.request(address(path, query), method, json === undefined ? body : JSON.stringify(json), { type, bearer });
    return { status: answer.status, ok: answer.status >= 200 && answer.status < 300, data: parse(answer.text) };
  } catch { return { status: 0, ok: false, data: null }; }
}
/** A file from the server, or null. */
export async function sendForBytes(path: string, query?: Record<string, string>): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const answer = await bridge.request(address(path, query), "GET", undefined, { binary: true });
    return answer.status === 200 && answer.bytes ? new Uint8Array(answer.bytes) : null;
  } catch { return null; }
}
/** The body of a file upload, for send's body and type. */
export function uploadForm(fields: Record<string, string>, file: { field: string; name: string; type: string; bytes: Uint8Array }) {
  const mark = `everwood-${crypto.randomUUID()}`, words = new TextEncoder(), safe = file.name.replace(/["\\\r\n]/g, "_");
  const head = Object.entries(fields).map(([name, value]) => `--${mark}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`).join("")
    + `--${mark}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${safe}"\r\nContent-Type: ${file.type}\r\n\r\n`;
  const parts = [words.encode(head), file.bytes, words.encode(`\r\n--${mark}--\r\n`)], body = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { body.set(part, at); at += part.length; }
  return { body, type: `multipart/form-data; boundary=${mark}` };
}
