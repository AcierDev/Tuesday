const { EXTERNAL_PROTOCOLS, POPUP_HOSTS } = require("./config.cjs");

/** Where a link goes: "app", "browser" (the person's own browser) or "block". */
function destination(target, site, { popup = false } = {}) {
  if (popup && target === "about:blank") return "app";
  let url;
  try {
    url = new URL(target);
  } catch {
    return "block";
  }
  // blob: addresses carry the origin of the page that made them (label PDFs).
  if (url.origin === new URL(site).origin && ["https:", "http:", "blob:"].includes(url.protocol)) return "app";
  if (popup && url.protocol === "https:" && POPUP_HOSTS.includes(url.host)) return "app";
  return EXTERNAL_PROTOCOLS.includes(url.protocol) ? "browser" : "block";
}

/** The saved window position, unless it is damaged or on a screen that is gone. */
function usableBounds(saved, screens) {
  const numbers = saved && ["x", "y", "width", "height"].every((key) => Number.isInteger(saved[key]));
  if (!numbers) return null;
  const visible = screens.some((s) => saved.x < s.x + s.width && saved.x + saved.width > s.x
    && saved.y >= s.y && saved.y < s.y + s.height);
  return visible ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height } : null;
}

module.exports = { destination, usableBounds };
