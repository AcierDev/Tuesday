const MIB = 1024 * 1024;

export const PHONE_LINK_LIMITS = {
  maxItems: 5_000,
  /** One conversation, scrambled. */
  maxItemLength: 2 * MIB,
  /** One sync from the Mac. It sends the rest in the next one. */
  maxSyncLength: 8 * MIB,
  maxItemsPerSync: 200,
  maxFileBytes: 8 * MIB,
  maxFiles: 3_000,
  maxCommandLength: 256 * 1024,
  /** Requests nobody has picked up yet. */
  maxWaiting: 100,
  maxCommandsPerSync: 20,
  maxCommandsListed: 100,
  /** The Mac's check-in is saved about this often, not on every sync. */
  seenEveryMs: 15_000,
  /** Finished requests are kept this long, so a phone that was off still learns the result. */
  maxDevices: 5,
  keepResultsMs: 14 * 24 * 60 * 60 * 1000,
} as const;
