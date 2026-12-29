const path = require("node:path");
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

/** The address of a request from the app's own screens, or null for anything but the dashboard's own data. */
function apiAddress(path, site) {
  if (typeof path !== "string" || !path.startsWith("/api/") || !URL.canParse(path, site)) return null;
  const url = new URL(path, site);
  return url.origin === new URL(site).origin && url.pathname.startsWith("/api/") ? url.href : null;
}

/** A name that is safe to suggest in a save window. */
function fileName(name) {
  const clean = String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/^\.+|[. ]+$/g, "").slice(0, 120);
  return clean || "Everwood";
}

/** The file behind one of the app's own addresses, or null when it isn't in that folder. */
function screenFile(address, folder) {
  const { pathname } = new URL(address);
  const file = path.join(folder, pathname === "/" ? "index.html" : decodeURIComponent(pathname));
  return file.startsWith(folder + path.sep) ? file : null;
}

/** The saved window position, unless it is damaged or on a screen that is gone. */
function usableBounds(saved, screens) {
  const numbers = saved && ["x", "y", "width", "height"].every((key) => Number.isInteger(saved[key]));
  if (!numbers) return null;
  const visible = screens.some((s) => saved.x < s.x + s.width && saved.x + saved.width > s.x
    && saved.y >= s.y && saved.y < s.y + s.height);
  return visible ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height } : null;
}

module.exports = { apiAddress, destination, fileName, screenFile, usableBounds };
