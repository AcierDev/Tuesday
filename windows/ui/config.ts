/** Set at build time for tests. The real app always talks to the live dashboard. */
export const SITE: string = import.meta.env?.VITE_SITE ?? "https://everwoodpanel.com";

export const TIMING = {
  /** How often an open window asks whether its login changed. */
  memberMs: 60_000,
  /** How often the app looks for news while it is open. */
  pollMs: 8_000,
  /** Quicker while something is on its way to the Mac. */
  busyPollMs: 2_500,
  ordersMs: 45_000,
  /** How often the app looks for answers from Box Making. */
  boxesMs: 60_000,
  requestMs: 20_000,
  /** The Mac checks in about every 15 seconds. */
  macAwakeMs: 60_000,
  draftSaveMs: 1_500,
  noticeMs: 5_000,
  /** How long to watch for an answer that needs the Mac. */
  answerMs: 120_000,
  /** After this, a request the Mac picked up but never answered counts as lost. */
  lostMs: 600_000,
} as const;

export const LIMITS = {
  messagesShown: 30,
  reply: 20_000,
  directions: 1_000,
  /** What Codex accepts. */
  codexDraft: 8_000,
  ordersShown: 60,
  dueShown: 6,
  search: 100,
} as const;

export const SHOP_ZONE = "America/Los_Angeles";
/** A closing line and a name at the end of a draft. Saved replies go above it. */
export const SIGN_OFF = /(?:^|\n)((?:Best|Best regards|Kind regards|Thanks|Thank you|Warmly|Sincerely),\n[^\n]{1,40})$/;
