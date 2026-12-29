// Wrong sign-ins are counted per address, per account and overall. Counts live in
// memory, which suits the single server process; a restart clears them.
import {
  createSiteAccessLimiter, SITE_ACCESS_FAILURE_WINDOW_MS, SITE_ACCESS_MAX_FAILURES_PER_CLIENT, SITE_ACCESS_MAX_FAILURES_TOTAL,
} from "../site-access-rate-limit";
import { ACCOUNT_LIMITS, SIGN_IN_LIMITS } from "./config";

const EVERYONE = "everyone";
type Limiter = ReturnType<typeof createSiteAccessLimiter>;
type Counter = { limiter: Limiter; key: string };
type Who = {
  client: string;
  /** Empty for the shared site password. */
  username?: string;
  account?: { id: string; version: number } | null;
  /** This browser has signed in to this account before, with its current password. */
  knownDevice?: boolean;
};
export type SignInAttempt = { retryAfterMs: number; succeed: () => void; cancel: () => void };

export function createSignInLimits() {
  const perKey = (windowMs: number, maxPerClient: number) => createSiteAccessLimiter({ windowMs, maxPerClient, maxTotal: Infinity });
  const clients = perKey(SITE_ACCESS_FAILURE_WINDOW_MS, SITE_ACCESS_MAX_FAILURES_PER_CLIENT);
  const everyone = perKey(SITE_ACCESS_FAILURE_WINDOW_MS, SITE_ACCESS_MAX_FAILURES_TOTAL);
  const accountShort = perKey(SIGN_IN_LIMITS.accountWindowMs, SIGN_IN_LIMITS.maxFailuresPerAccount);
  const accountDay = perKey(SIGN_IN_LIMITS.accountDayMs, SIGN_IN_LIMITS.maxFailuresPerAccountPerDay);

  // Known devices are counted apart, so a stranger's guesses can't shut them out.
  // The version makes a new password start a fresh count. Unknown usernames are
  // counted the same way, so being blocked doesn't reveal which ones exist.
  const accountKey = ({ username = "", account, knownDevice }: Who) => {
    const version = account?.version ?? 0;
    return knownDevice && account ? `device:${account.id}:${version}`
      : `name:${username.slice(0, ACCOUNT_LIMITS.maxUsernameLength + 1)}:${version}`;
  };

  return {
    clientRetryAfterMs: (client: string, now = Date.now()) => clients.retryAfterMs(client, now),
    /**
     * Counts the attempt as wrong before the password is checked, so guesses sent
     * all at once can't slip past the limit. A right password takes it back.
     */
    begin(who: Who, now = Date.now()): SignInAttempt {
      const shared: Counter[] = who.knownDevice ? [] : [{ limiter: everyone, key: EVERYONE }];
      const key = accountKey(who);
      if (who.username) shared.push({ limiter: accountShort, key }, { limiter: accountDay, key });
      const counters = [{ limiter: clients, key: who.client }, ...shared];
      const undo = (counted: Counter[]) => counted.forEach((counter) => counter.limiter.undoFailure(counter.key));

      const retryAfterMs = Math.max(...counters.map((counter) => counter.limiter.retryAfterMs(counter.key, now)));
      if (retryAfterMs > 0) return { retryAfterMs, succeed() {}, cancel() {} };
      for (const counter of counters) counter.limiter.recordFailure(counter.key, now);
      return {
        retryAfterMs: 0,
        succeed() { clients.recordSuccess(who.client); undo(shared); },
        cancel() { undo(counters); },
      };
    },
  };
}
