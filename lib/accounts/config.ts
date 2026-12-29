export const ACCOUNT_LIMITS = {
  /** Admins see everything and manage people, so theirs stays longer. */
  minPasswordLength: { admin: 8, employee: 4 },
  maxPasswordLength: 200,
  maxNameLength: 60,
  minUsernameLength: 2,
  maxUsernameLength: 60,
  maxAccounts: 100,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;
export const ACCOUNT_TIMING = {
  /** How long a sign-in lasts without being used. Browsers allow at most 400 days. */
  sessionMs: 400 * DAY_MS,
  /** A sign-in in use is extended about this often, so it never runs out. */
  sessionRenewMs: DAY_MS,
  /** How long a removed account or changed access can keep working. */
  lookupCacheMs: 5_000,
  /** Give up on a slow account lookup instead of holding the page. */
  lookupTimeoutMs: 4_000,
  /** How often an open tab checks its own access. */
  viewerRefreshMs: 60_000,
} as const;

/**
 * Wrong tries allowed for one account across all addresses. These, not the password
 * length, are what keep a 4-character password from being guessed.
 */
export const SIGN_IN_LIMITS = {
  accountWindowMs: 15 * 60 * 1000,
  maxFailuresPerAccount: 10,
  accountDayMs: DAY_MS,
  maxFailuresPerAccountPerDay: 30,
} as const;

export const SHARED_CONVERSATION_LIMITS = {
  maxMessages: 500,
  maxMessageLength: 20_000,
  maxTitleLength: 200,
  maxFieldLength: 300,
  maxNoteLength: 2_000,
  maxBodyBytes: 2_000_000,
  maxListed: 300,
} as const;
