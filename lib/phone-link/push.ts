import { createPrivateKey, sign } from "node:crypto";
import { connect } from "node:http2";
import type { LinkDevice, PhoneLinkStore } from "./store";

const APP = "com.everwood.studio.phone";
const LIVE = "https://api.push.apple.com", TEST = "https://api.sandbox.push.apple.com";
const TIMEOUT_MS = 10_000, KEEP_SECONDS = 24 * 60 * 60;
/** Apple refuses a pass older than an hour. */
const PASS_MS = 40 * 60 * 1000;
const GONE = 410, BAD = 400;
/** The same for every message. This server doesn't know who wrote. */
const ALERT = { aps: { alert: { title: "New customer message", body: "Open Everwood to read it." }, sound: "default", "thread-id": "news" } };

type Settings = { key: string; keyId: string; team: string };
export type Deliver = (device: LinkDevice, settings: Settings) => Promise<{ status: number; reason: string }>;

export function pushSettings(env: Record<string, string | undefined> = process.env): Settings | null {
  const { APNS_KEY: key, APNS_KEY_ID: keyId, APNS_TEAM_ID: team } = env;
  return key && keyId && team ? { key: key.replace(/\\n/g, "\n"), keyId, team } : null;
}

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
export function makePass({ key, keyId, team }: Settings, now = Date.now()): string {
  const text = `${part({ alg: "ES256", kid: keyId })}.${part({ iss: team, iat: Math.floor(now / 1000) })}`;
  return `${text}.${sign("sha256", Buffer.from(text), { key: createPrivateKey(key), dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
let pass: { text: string; keyId: string; at: number } | undefined;
function currentPass(settings: Settings) {
  if (!pass || pass.keyId !== settings.keyId || Date.now() - pass.at > PASS_MS) pass = { text: makePass(settings), keyId: settings.keyId, at: Date.now() };
  return pass.text;
}

const toApple: Deliver = (device, settings) => new Promise((done, failed) => {
  const line = connect(device.test ? TEST : LIVE);
  const stop = (error: Error) => { line.destroy(); failed(error); };
  line.on("error", stop);
  const asked = line.request({ ":method": "POST", ":path": `/3/device/${device.token}`, authorization: `bearer ${currentPass(settings)}`, "apns-topic": APP,
    "apns-push-type": "alert", "apns-priority": "10", "apns-collapse-id": "news", "apns-expiration": String(Math.floor(Date.now() / 1000) + KEEP_SECONDS) });
  let status = 0, text = "";
  asked.setTimeout(TIMEOUT_MS, () => stop(new Error("Apple didn't answer.")));
  asked.on("response", (headers) => { status = Number(headers[":status"]); });
  asked.setEncoding("utf8");
  asked.on("data", (piece: string) => { text += piece; });
  asked.on("error", stop);
  asked.on("end", () => { line.close(); let reason = ""; try { reason = JSON.parse(text).reason ?? ""; } catch { /* Success has no text. */ } done({ status, reason }); });
  asked.end(JSON.stringify(ALERT));
});

/** Tells the owner's iPhones that something arrived. Never throws: a missed alert must not stop the inbox. */
export async function alertPhones(store: PhoneLinkStore, owner: string, settings = pushSettings(), deliver: Deliver = toApple): Promise<void> {
  if (!settings) return;
  try {
    await Promise.all((await store.devices(owner)).map(async (device) => {
      try {
        const { status, reason } = await deliver(device, settings);
        if (status === GONE || (status === BAD && reason === "BadDeviceToken")) await store.removeDevice(owner, device.token);
        else if (status !== 200) console.error("Phone alert refused:", status, reason);
      } catch (error) { console.error("Phone alert failed:", (error as Error).message); }
    }));
  } catch (error) { console.error("Phone alerts failed:", (error as Error).message); }
}
