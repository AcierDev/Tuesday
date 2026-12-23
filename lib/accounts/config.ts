export const ACCOUNT_LIMITS = {
  minPasswordLength: 8,
  maxPasswordLength: 200,
  maxNameLength: 60,
  minUsernameLength: 2,
  maxUsernameLength: 60,
  maxAccounts: 100,
} as const;

export const ACCOUNT_TIMING = {
  /** How long a removed account or changed access can keep working. */
  lookupCacheMs: 5_000,
  /** Give up on a slow account lookup instead of holding the page. */
  lookupTimeoutMs: 4_000,
  /** How often an open tab checks its own access. */
  viewerRefreshMs: 60_000,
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
