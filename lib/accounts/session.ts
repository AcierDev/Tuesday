import { SITE_ACCESS_COOKIE, signValue, equalConstantTime, verifyAccessToken } from "../site-access";
import { siteAccessSecret } from "../site-access-config";
import { canOpen, type Area, type Viewer } from "./access-map";
import { ACCOUNT_TIMING } from "./config";
import { accountStore, type AccountRecord, type AccountStore } from "./store";

const ACCOUNT_TOKEN_PREFIX = "account";
const TOKEN_PATTERN = /^account\.([a-z0-9-]+)\.(\d+)\.(\d+)\.([a-f0-9]+)$/;

export async function createAccountToken(account: Pick<AccountRecord, "id" | "version">, secret: string,
  now = Date.now(), durationMs: number = ACCOUNT_TIMING.sessionMs): Promise<string> {
  const payload = `${ACCOUNT_TOKEN_PREFIX}.${account.id}.${account.version}.${now + durationMs}`;
  return `${payload}.${await signValue(payload, secret)}`;
}

export const isAccountToken = (token: string) => token.startsWith(`${ACCOUNT_TOKEN_PREFIX}.`);

async function readAccountToken(token: string, secret: string, now: number): Promise<{ id: string; version: number; expiresAt: number } | null> {
  const match = TOKEN_PATTERN.exec(token);
  if (!match || !secret) return null;
  const [, id = "", version, expiresAt, supplied = ""] = match;
  if (Number(expiresAt) <= now) return null;
  const payload = token.slice(0, token.lastIndexOf("."));
  return equalConstantTime(supplied, await signValue(payload, secret)) ? { id, version: Number(version), expiresAt: Number(expiresAt) } : null;
}

/** A longer-lasting copy of a sign-in that is in use, or null when it isn't due. Call only after the account checks out. */
export async function renewedSession(token: string | undefined, secret: string, now = Date.now()): Promise<{ token: string; id: string; version: number } | null> {
  const session = token ? await readAccountToken(token, secret, now) : null;
  if (!session || session.expiresAt - now > ACCOUNT_TIMING.sessionMs - ACCOUNT_TIMING.sessionRenewMs) return null;
  return { token: await createAccountToken(session, secret, now), id: session.id, version: session.version };
}

export const viewerOf = (account: AccountRecord): Viewer => ({
  kind: "account", id: account.id, name: account.name, username: account.username, role: account.role, areas: account.areas as Area[],
});

/** The signed-in person, or null. Throws when the account can't be looked up. */
export async function resolveViewer(token: string | undefined, secret: string, store: Pick<AccountStore, "findById" | "readSettings">,
  now = Date.now()): Promise<Viewer | null> {
  if (!token) return null;
  if (isAccountToken(token)) {
    const session = await readAccountToken(token, secret, now);
    if (!session) return null;
    const account = await store.findById(session.id);
    return account?.active && account.version === session.version ? viewerOf(account) : null;
  }
  if (!(await verifyAccessToken(token, secret, now))) return null;
  return (await store.readSettings()).sharedPassword ? { kind: "shared" } : null;
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Account lookup timed out.")), ACCOUNT_TIMING.lookupTimeoutMs);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Short-lived cache in front of the account store for the check on every
 * request. A failed lookup is an error, never access.
 */
export function cachedAccountLookup(source: () => AccountStore = accountStore, now: () => number = Date.now) {
  const entries = new Map<string, { value: Promise<unknown>; expiresAt: number }>();
  const read = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const cached = entries.get(key);
    if (cached && cached.expiresAt > now()) return cached.value as Promise<T>;
    const value = withTimeout(load());
    entries.set(key, { value, expiresAt: now() + ACCOUNT_TIMING.lookupCacheMs });
    value.catch(() => { if (entries.get(key)?.value === value) entries.delete(key); });
    return value;
  };
  return {
    // Only ids from a validly signed token get here, so this can't be grown at will.
    findById: (id: string) => read(`account:${id}`, () => source().findById(id)),
    readSettings: () => read("settings", () => source().readSettings()),
  };
}

const KNOWN_DEVICE_PREFIX = "device";
export const knownDeviceCookie = (accountId: string) => `tuesday_known_device_${accountId}`;
/** Marks a browser that has signed in to this account. It opens nothing, and a new password ends it. */
export async function createKnownDeviceToken({ id, version }: Pick<AccountRecord, "id" | "version">, secret: string): Promise<string> {
  const payload = `${KNOWN_DEVICE_PREFIX}.${id}.${version}`;
  return `${payload}.${await signValue(payload, secret)}`;
}
export async function isKnownDevice(request: Request, account: Pick<AccountRecord, "id" | "version">, secret: string): Promise<boolean> {
  const supplied = readCookie(request, knownDeviceCookie(account.id));
  return !!supplied && !!secret && equalConstantTime(supplied, await createKnownDeviceToken(account, secret));
}

export const sessionToken = (request: Request) => readCookie(request, SITE_ACCESS_COOKIE);
function readCookie(request: Request, name: string): string | undefined {
  const prefix = `${name}=`;
  return (request.headers.get("cookie") ?? "").split(";").map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))?.slice(prefix.length);
}

/** Uncached; for route handlers that act on who is asking. */
export function viewerFromRequest(request: Request): Promise<Viewer | null> {
  return resolveViewer(sessionToken(request), siteAccessSecret(), accountStore());
}

/** Second check inside routes that read customer messages. */
export async function authorizeRequest(request: Request): Promise<boolean> {
  const viewer = await viewerFromRequest(request);
  return !!viewer && canOpen(viewer, new URL(request.url).pathname, request.method);
}
