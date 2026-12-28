// Everwood for Windows: the dashboard in its own window, with its own saved sign-in and updates.
// Nothing private is stored in the app. The website decides what each account can open.
const { app, BrowserWindow, dialog, Menu, screen, session, shell } = require("electron");
const { readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const config = require("./config.cjs");
const { destination, usableBounds } = require("./policy.cjs");

// Test copies can point at a local site. The installed app always uses the live one.
const SITE = (!app.isPackaged && process.env.EVERWOOD_SITE) || config.SITE;
const SELF_CHECK = process.argv.find((value) => value.startsWith("--self-check="))?.split("=")[1];
const OFFLINE_PAGE = path.join(__dirname, "offline.html");
const ABORTED = -3; // Chromium's code for a page load replaced by another one.
const windowFile = () => path.join(app.getPath("userData"), "window.json");

let main = null;
let updater = null;

const WEB_PREFERENCES = { contextIsolation: true, sandbox: true, nodeIntegration: false, plugins: true };

function openOutside(url) {
  void shell.openExternal(url).catch(() => undefined);
}

function guard(contents, { popup }) {
  const check = (event) => {
    if (event.isMainFrame === false) return;
    const where = destination(event.url, SITE, { popup });
    if (where === "app") return;
    event.preventDefault();
    if (where === "browser") openOutside(event.url);
  };
  contents.on("will-navigate", check);
  contents.on("will-redirect", check);
  contents.setWindowOpenHandler(({ url }) => {
    const where = destination(url, SITE, { popup: true });
    if (where === "browser") openOutside(url);
    if (where !== "app") return { action: "deny" };
    return {
      action: "allow",
      overrideBrowserWindowOptions: { ...config.POPUP, autoHideMenuBar: true, backgroundColor: "#ffffff", webPreferences: WEB_PREFERENCES },
    };
  });
  contents.on("did-create-window", (child) => guard(child.webContents, { popup: true }));
}

function readBounds() {
  try {
    return usableBounds(JSON.parse(readFileSync(windowFile(), "utf8")), screen.getAllDisplays().map((d) => d.workArea));
  } catch {
    return null;
  }
}

function rememberBounds(window) {
  let timer;
  const save = () => {
    if (window.isDestroyed() || window.isMinimized()) return;
    try {
      writeFileSync(windowFile(), JSON.stringify({ ...window.getNormalBounds(), maximized: window.isMaximized() }));
    } catch {
      // Only the window position is lost.
    }
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(save, config.SAVE_WINDOW_MS);
  };
  window.on("resize", later);
  window.on("move", later);
  window.on("close", save);
}

function wasMaximized() {
  try {
    return JSON.parse(readFileSync(windowFile(), "utf8")).maximized === true;
  } catch {
    return false;
  }
}

function createWindow() {
  main = new BrowserWindow({
    ...config.WINDOW,
    ...readBounds(),
    title: app.getName(),
    show: !SELF_CHECK,
    autoHideMenuBar: true,
    backgroundColor: config.BACKGROUND,
    webPreferences: WEB_PREFERENCES,
  });
  if (!SELF_CHECK && wasMaximized()) main.maximize();
  rememberBounds(main);
  guard(main.webContents, { popup: false });
  main.webContents.on("did-fail-load", (_event, code, _text, url, isMainFrame) => {
    if (isMainFrame && code !== ABORTED && !url.startsWith("file:")) {
      void main.loadFile(OFFLINE_PAGE, { query: { site: SITE } });
    }
  });
  main.on("closed", () => { main = null; });
  void main.loadURL(SITE).catch(() => undefined);
}

async function checkForUpdates(asked) {
  if (!updater) {
    if (asked) await dialog.showMessageBox({ message: "Updates work in the installed app." });
    return;
  }
  try {
    const result = await updater.checkForUpdates();
    if (asked && !result?.isUpdateAvailable) await dialog.showMessageBox({ message: `Everwood ${app.getVersion()} is the newest version.` });
    else if (asked) await dialog.showMessageBox({ message: `Everwood ${result.updateInfo.version} is downloading. You can keep working.` });
  } catch {
    if (asked) await dialog.showMessageBox({ type: "warning", message: "Could not check for updates. Try again later." });
  }
}

function startUpdates() {
  if (!app.isPackaged || SELF_CHECK) return;
  ({ autoUpdater: updater } = require("electron-updater"));
  updater.autoInstallOnAppQuit = true;
  updater.on("error", () => undefined);
  updater.on("update-downloaded", async ({ version }) => {
    const { response } = await dialog.showMessageBox({
      message: `Everwood ${version} is ready.`,
      detail: "Restart now, or it installs when you close the app.",
      buttons: ["Restart now", "Later"], defaultId: 0, cancelId: 1,
    });
    if (response === 0) updater.quitAndInstall();
  });
  void checkForUpdates(false);
  setInterval(() => void checkForUpdates(false), config.UPDATE_CHECK_MS);
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "File", submenu: [
      { label: "Print…", accelerator: "CmdOrCtrl+P", click: (_item, window) => window?.webContents?.print() },
      { type: "separator" }, { role: "quit" },
    ] },
    { role: "editMenu" },
    { label: "View", submenu: [
      { label: "Back", accelerator: "Alt+Left", click: () => main?.webContents.navigationHistory.goBack() },
      { label: "Forward", accelerator: "Alt+Right", click: () => main?.webContents.navigationHistory.goForward() },
      { role: "reload" }, { type: "separator" },
      { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" },
    ] },
    { label: "Help", submenu: [
      { label: "Check for updates", click: () => void checkForUpdates(true) },
      { label: `Version ${app.getVersion()}`, enabled: false },
    ] },
  ]));
}

/** Used by the build: opens the sign-in page unseen, writes what loaded, and quits. */
function selfCheck() {
  const finish = (result, code) => {
    writeFileSync(SELF_CHECK, JSON.stringify({ version: app.getVersion(), ...result }));
    app.exit(code);
  };
  const timer = setTimeout(() => finish({ error: "timed out" }, 1), config.SELF_CHECK_MS);
  main.webContents.once("did-finish-load", async () => {
    clearTimeout(timer);
    const page = await main.webContents.executeJavaScript(
      "({ title: document.title, agent: navigator.userAgent, pdf: navigator.pdfViewerEnabled, node: typeof require })");
    const url = main.webContents.getURL();
    finish({ url, ...page }, url.startsWith(SITE) ? 0 : 1);
  });
}

if (!SELF_CHECK && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(config.APP_ID);
  app.userAgentFallback = `${app.userAgentFallback} ${config.AGENT}/${app.getVersion()}`;
  app.on("second-instance", () => {
    if (!main) return;
    if (main.isMinimized()) main.restore();
    main.focus();
  });
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(() => {
    const allowed = (permission, origin) => config.PERMISSIONS.includes(permission) && new URL(origin).origin === new URL(SITE).origin;
    session.defaultSession.setPermissionRequestHandler((_contents, permission, answer, details) => {
      answer(URL.canParse(details.requestingUrl) && allowed(permission, details.requestingUrl));
    });
    session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) => URL.canParse(origin) && allowed(permission, origin));
    buildMenu();
    createWindow();
    if (SELF_CHECK) selfCheck();
    else startUpdates();
  });
}
