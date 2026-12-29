// Scrambles everything that passes through the server. Only the Mac and this computer have the key.
// The label ties each sealed item to its place, so one can't be swapped for another.

const NONCE = 12;
const KEY_BYTES = 32;
const ID_LENGTH = 32;
const PREFIX = "EVERWOOD1";

export type Pairing = { generation: string; key: string };

const bytesOf = (text: string) => new TextEncoder().encode(text);
export function toBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let text = "";
  for (let at = 0; at < bytes.length; at += CHUNK) text += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  return btoa(text);
}
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let at = 0; at < raw.length; at++) bytes[at] = raw.charCodeAt(at);
  return bytes;
}

/** Reads the code the Mac shows. Null when it isn't one. */
export function readPairing(text: string): Pairing | null {
  const [prefix, generation = "", key = "", extra] = text.trim().split(":");
  if (prefix !== PREFIX || extra !== undefined || !/^[a-f0-9]{32}$/.test(generation) || !/^[A-Za-z0-9_-]{43}$/.test(key)) return null;
  const plain = key.replace(/-/g, "+").replace(/_/g, "/") + "=";
  return fromBase64(plain).length === KEY_BYTES ? { generation, key: plain } : null;
}

export class Sealer {
  private constructor(private readonly key: CryptoKey) {}
  static async open(pairing: Pairing) {
    return new Sealer(await crypto.subtle.importKey("raw", fromBase64(pairing.key), "AES-GCM", false, ["encrypt", "decrypt"]));
  }
  async seal(label: string, value: unknown): Promise<string> {
    const nonce = crypto.getRandomValues(new Uint8Array(NONCE));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: bytesOf(label) }, this.key, bytesOf(JSON.stringify(value))));
    const all = new Uint8Array(NONCE + sealed.length);
    all.set(nonce);
    all.set(sealed, NONCE);
    return toBase64(all);
  }
  /** Throws when the data was changed, moved or sealed with another key. */
  async openBytes(label: string, sealed: string): Promise<ArrayBuffer> {
    const all = fromBase64(sealed);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, NONCE), additionalData: bytesOf(label) }, this.key, all.slice(NONCE));
  }
  async open<T>(label: string, sealed: string): Promise<T> {
    return JSON.parse(new TextDecoder().decode(await this.openBytes(label, sealed))) as T;
  }
}

export function newId(): string {
  return [...crypto.getRandomValues(new Uint8Array(ID_LENGTH / 2))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
