// Pages left out of the menu but still working at their address. Remove one to
// bring it back. The Mac app has its own list: TuesdaySection.hidden.
//
// /messages: only showed what the reply automation, retired December 22, 2026,
// saved to it, so its list no longer changes.
export const HIDDEN_PAGES: ReadonlySet<string> = new Set(["/messages"]);

export const isShown = (href: string): boolean => !HIDDEN_PAGES.has(href);
