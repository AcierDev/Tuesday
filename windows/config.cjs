// Settings for the Windows app. No secrets here: this repository and the installer are public.
module.exports = {
  SITE: "https://everwoodpanel.com",
  /** Added to the user agent, so the site knows not to offer the download inside the app. */
  AGENT: "EverwoodApp",
  /** The app's own screens, read from inside the installer. */
  SCREENS: "everwood://app",
  APP_ID: "com.everwood.studio.windows",
  BACKGROUND: "#020617",
  WINDOW: { width: 1400, height: 900, minWidth: 940, minHeight: 600 },
  POPUP: { width: 900, height: 900 },
  /** Etsy's own sign-in page, opened from Shipping and Etsy settings, has to finish inside the app. */
  POPUP_HOSTS: ["www.etsy.com"],
  EXTERNAL_PROTOCOLS: ["https:", "http:", "mailto:"],
  PERMISSIONS: ["clipboard-sanitized-write", "fullscreen"],
  /** Dashboard pages carry their own sidebar, and the app has one already. */
  PAGE_CSS: `aside.fixed.inset-y-0, div.fixed.bottom-3[class*="lg:hidden"] { display: none !important; }
    .lg\\:ml-64, .lg\\:ml-\\[4\\.25rem\\] { margin-left: 0 !important; }`,
  REQUEST_MS: 20_000,
  UPDATE_CHECK_MS: 60 * 60 * 1000,
  /** A downloaded update installs by itself once nobody has touched the computer for this long. */
  UPDATE_IDLE_S: 2 * 60 * 60,
  UPDATE_IDLE_CHECK_MS: 5 * 60 * 1000,
  SAVE_WINDOW_MS: 500,
  SELF_CHECK_MS: 60_000,
};
