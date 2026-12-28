// Settings for the Windows app. No secrets here: this repository and the installer are public.
module.exports = {
  SITE: "https://everwoodpanel.com",
  /** Added to the user agent, so the site knows not to offer the download inside the app. */
  AGENT: "EverwoodApp",
  APP_ID: "com.everwood.studio.windows",
  BACKGROUND: "#111827",
  WINDOW: { width: 1400, height: 900, minWidth: 420, minHeight: 500 },
  POPUP: { width: 900, height: 900 },
  /** Etsy's own sign-in page, opened from Shipping and Etsy settings, has to finish inside the app. */
  POPUP_HOSTS: ["www.etsy.com"],
  EXTERNAL_PROTOCOLS: ["https:", "http:", "mailto:"],
  PERMISSIONS: ["clipboard-sanitized-write", "fullscreen"],
  UPDATE_CHECK_MS: 4 * 60 * 60 * 1000,
  SAVE_WINDOW_MS: 500,
  SELF_CHECK_MS: 60_000,
};
