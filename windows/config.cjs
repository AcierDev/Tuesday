// Settings for the Windows app. No secrets here: this repository and the installer are public.
module.exports = {
  SITE: "https://everwoodpanel.com",
  /** Added to the user agent, so the site knows not to offer the download inside the app. */
  AGENT: "EverwoodApp",
  /** The app's own screens, read from inside the installer. */
  SCREENS: "everwood://app",
  APP_ID: "com.everwood.studio.windows",
  BACKGROUND: "#020617",
  /** The same sizes as the Mac app. */
  WINDOW: { width: 1220, height: 790, minWidth: 1070, minHeight: 690 },
  /** Windows draws its own buttons over this strip along the top. Same height as --strip in mac.css. */
  TITLE_BAR: { color: "#00000000", symbolColor: "#b3bdcb", height: 30 },
  /** The shop's table saw, on its own network. The only plain address the screens may open. */
  SAW: "http://192.168.1.228",
  POPUP: { width: 900, height: 900 },
  /** Etsy's own sign-in page, opened from Shipping and Etsy settings, has to finish inside the app. */
  POPUP_HOSTS: ["www.etsy.com"],
  EXTERNAL_PROTOCOLS: ["https:", "http:", "mailto:"],
  PERMISSIONS: ["clipboard-sanitized-write", "fullscreen"],
  /** Dashboard pages carry their own sidebar, and the app has one already. */
  PAGE_CSS: `aside.fixed.inset-y-0, div.fixed.bottom-3[class*="lg:hidden"] { display: none !important; }
    .lg\\:ml-64, .lg\\:ml-\\[4\\.25rem\\] { margin-left: 0 !important; }`,
  REQUEST_MS: 20_000,
  /** Labels, uploads and answers that take the server longer. */
  LONG_REQUEST_MS: 180_000,
  /** Live changes to orders: when to connect again, and how long a silent connection counts as open. */
  CHANGES: { path: "/api/items/changes", reconnectMs: 15_000, idleMs: 70_000 },
  PRINT_LOAD_MS: 30_000,
  UPDATE_CHECK_MS: 30 * 60 * 1000,
  /** A downloaded update installs by itself once nobody has touched the computer for this long and nothing is open or on its way. */
  UPDATE_QUIET_S: 5 * 60,
  UPDATE_QUIET_CHECK_MS: 60 * 1000,
  /** After this long it installs even with a form left open. */
  UPDATE_IDLE_S: 2 * 60 * 60,
  UPDATE_RETRY_MS: 24 * 60 * 60 * 1000,
  SAVE_WINDOW_MS: 500,
  SELF_CHECK_MS: 60_000,
};
