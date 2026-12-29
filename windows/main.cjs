// Everwood for Windows: the inbox, orders and dashboard in one window, with its own saved sign-in and updates.
// Nothing private is in the installer. The inbox opens only with a code from the owner's Mac. The website decides what each account can open.
const { app, BrowserWindow, dialog, ipcMain, Menu, net, Notification, powerMonitor, protocol, safeStorage, screen, session, shell, WebContentsView } = require("electron");
const { readFileSync, writeFileSync } = require("node:fs");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const config = require("./config.cjs");
const { apiAddress, destination, screenFile, usableBounds } = require("./policy.cjs");

// Test copies can point at a local site. The installed app always uses the live one.
const SITE = (!app.isPackaged && process.env.EVERWOOD_SITE) || config.SITE;
const SELF_CHECK = process.argv.find((value) => value.startsWith("--self-check="))?.split("=")[1];
/** Used by the build to try the unattended update without waiting for the computer to be idle. */
const UPDATE_AT_ONCE = process.argv.includes("--update-at-once");
const SCREENS = path.join(__dirname, "screens");
const OFFLINE_PAGE = path.join(__dirname, "offline.html");
const ABORTED = -3; // Chromium's code for a page load replaced by another one.
const windowFile = () => path.join(app.getPath("userData"), "window.json");

const secretsFile = () => path.join(app.getPath("userData"), "secrets.json");

let main = null;
/** The dashboard page shown inside the app, when there is one. */
let page = null;
let updater = null;
let readyVersion = "";
let newsAt = "";

const WEB_PREFERENCES = { contextIsolation: true, sandbox: true, nodeIntegration: false, plugins: true };

function openOutside(url) {
  void shell.openExternal(url).catch(() => undefined);
}

protocol.registerSchemesAsPrivileged([{ scheme: new URL(config.SCREENS).protocol.slice(0, -1), privileges: { standard: true, secure: true } }]);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf" };
async function serveScreen(request) {
  const file = screenFile(request.url, SCREENS);
  try {
    return new Response(await readFile(file), { headers: { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

// MARK: What the app's own screens may ask

/** Encrypted by Windows for this person's account. */
function readSecrets() {
  try {
    return JSON.parse(safeStorage.decryptString(readFileSync(secretsFile())));
  } catch {
    return {};
  }
}
function writeSecrets(change) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("Windows can't keep the key safe right now.");
  writeFileSync(secretsFile(), safeStorage.encryptString(JSON.stringify({ ...readSecrets(), ...change })));
}

async function askSite(route, method, body) {
  const url = apiAddress(route, SITE);
  if (!url) throw new Error("Not a dashboard address.");
  const answer = await net.fetch(url, {
    method, credentials: "include", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(config.REQUEST_MS),
    ...(body === undefined ? {} : { body, headers: { "Content-Type": "application/json" } }),
  });
  return { status: answer.status, text: await answer.text() };
}

function closePage() {
  if (!page) return;
  main?.contentView.removeChildView(page);
  page.webContents.close();
  page = null;
}
function showPage(route, { x, y, width, height }) {
  const url = new URL(route, SITE);
  if (url.origin !== new URL(SITE).origin) return;
  const zoom = main.webContents.getZoomFactor();
  const box = Object.fromEntries(Object.entries({ x, y, width, height }).map(([side, value]) => [side, Math.round(value * zoom)]));
  if (page?.route === route) return page.setBounds(box);
  closePage();
  const view = Object.assign(new WebContentsView({ webPreferences: WEB_PREFERENCES }), { route });
  page = view;
  view.setBackgroundColor(config.BACKGROUND);
  view.setBounds(box);
  guard(view.webContents, { popup: false });
  view.webContents.on("dom-ready", () => void view.webContents.insertCSS(config.PAGE_CSS));
  view.webContents.on("did-navigate", (_event, address) => {
    if (new URL(address).pathname === "/access") main?.webContents.send("expired");
  });
  view.webContents.on("did-fail-load", (_event, code, _text, address, isMainFrame) => {
    if (isMainFrame && code !== ABORTED && !address.startsWith("file:")) void view.webContents.loadFile(OFFLINE_PAGE, { query: { site: url.href } });
  });
  main.contentView.addChildView(view);
  void view.webContents.loadURL(url.href).catch(() => undefined);
}

/** Tells the person about a new message. Never who wrote or what. */
function sawNews(at) {
  const isNew = newsAt && at > newsAt;
  newsAt = at > newsAt ? at : newsAt;
  if (!isNew || main?.isFocused() || !Notification.isSupported()) return;
  const alert = new Notification({ title: "New customer message", body: "Open Everwood to read it." });
  alert.on("click", showMain);
  alert.show();
}

const ACTIONS = {
  readSecret: (name) => readSecrets()[name] ?? null,
  saveSecret: (name, value) => writeSecrets({ [name]: value }),
  removeSecret: (name) => writeSecrets({ [name]: undefined }),
  request: askSite,
  showPage,
  hidePage: closePage,
  reloadPage: () => page?.webContents.reload(),
  pageBack: () => {
    const history = page?.webContents.navigationHistory;
    if (!history?.canGoBack()) return false;
    history.goBack();
    return true;
  },
  forgetSite: async () => {
    closePage();
    newsAt = "";
    await session.defaultSession.clearStorageData({ origin: SITE });
    await session.defaultSession.clearStorageData({ storages: ["cookies"] });
    await session.defaultSession.clearCache();
  },
  openLink: (url) => { if (destination(url, SITE) !== "block" && url.startsWith("https:")) openOutside(url); },
  sawNews,
  installUpdate: () => { if (readyVersion) updater.quitAndInstall(true, true); },
};
function answerScreens() {
  for (const [name, action] of Object.entries(ACTIONS)) {
    ipcMain.handle(name, (event, ...values) => {
      // Only the app's own screens, never a dashboard page or anything it opened.
      if (event.senderFrame !== main?.webContents.mainFrame || !event.senderFrame.url.startsWith(`${config.SCREENS}/`)) throw new Error("Not allowed.");
      return action(...values);
    });
  }
}

function showMain() {
  if (!main) return;
  if (main.isMinimized()) main.restore();
  main.focus();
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
    // Keeps looking for new messages while the window is minimized.
    webPreferences: { ...WEB_PREFERENCES, preload: path.join(__dirname, "preload.cjs"), backgroundThrottling: false },
  });
  if (!SELF_CHECK && wasMaximized()) main.maximize();
  rememberBounds(main);
  // The app's own screens never lead anywhere else.
  main.webContents.on("will-navigate", (event) => event.preventDefault());
  main.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  main.webContents.on("did-finish-load", () => { if (readyVersion) main.webContents.send("update", readyVersion); });
  main.on("closed", () => { main = null; page = null; });
  void main.loadURL(`${config.SCREENS}/`);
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
  // It installs when the app closes, when someone presses Update ready, or once nobody is around.
  updater.on("update-downloaded", ({ version }) => {
    readyVersion = version;
    main?.webContents.send("update", version);
    if (UPDATE_AT_ONCE) ACTIONS.installUpdate();
  });
  setInterval(() => {
    if (readyVersion && powerMonitor.getSystemIdleTime() >= config.UPDATE_IDLE_S) ACTIONS.installUpdate();
  }, config.UPDATE_IDLE_CHECK_MS);
  void checkForUpdates(false);
  setInterval(() => void checkForUpdates(false), config.UPDATE_CHECK_MS);
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "File", submenu: [
      { label: "Print…", accelerator: "CmdOrCtrl+P", click: (_item, window) => (window === main ? page ?? main : window)?.webContents.print() },
      { type: "separator" }, { role: "quit" },
    ] },
    { role: "editMenu" },
    { label: "View", submenu: [
      { label: "Back", accelerator: "Alt+Left", click: () => ACTIONS.pageBack() },
      { label: "Forward", accelerator: "Alt+Right", click: () => page?.webContents.navigationHistory.goForward() },
      { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => (page ?? main)?.webContents.reload() }, { type: "separator" },
      { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" },
    ] },
    { label: "Help", submenu: [
      { label: "Check for updates", click: () => void checkForUpdates(true) },
      { label: `Version ${app.getVersion()}`, enabled: false },
    ] },
  ]));
}

/** Used by the build: opens the sign-in screen unseen, asks the site one question, writes what happened, and quits. */
function selfCheck() {
  const finish = (result, code) => {
    writeFileSync(SELF_CHECK, JSON.stringify({ version: app.getVersion(), ...result }));
    app.exit(code);
  };
  const timer = setTimeout(() => finish({ error: "timed out" }, 1), config.SELF_CHECK_MS);
  main.webContents.once("did-finish-load", async () => {
    try {
      const shown = await main.webContents.executeJavaScript(`new Promise((done) => { const look = () => {
        const field = document.querySelector("input[autocomplete=username]");
        if (field) done({ title: document.title, signIn: true, node: typeof require }); else setTimeout(look, 100); }; look(); })`);
      const answer = await main.webContents.executeJavaScript('window.everwood.request("/api/version", "GET")');
      const safe = safeStorage.isEncryptionAvailable();
      clearTimeout(timer);
      finish({ ...shown, site: answer.status, safe }, answer.status === 200 && safe ? 0 : 1);
    } catch (error) {
      finish({ error: error.message }, 1);
    }
  });
}

if (!SELF_CHECK && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(config.APP_ID);
  app.userAgentFallback = `${app.userAgentFallback} ${config.AGENT}/${app.getVersion()}`;
  app.on("second-instance", showMain);
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(() => {
    const allowed = (permission, origin) => config.PERMISSIONS.includes(permission) && new URL(origin).origin === new URL(SITE).origin;
    session.defaultSession.setPermissionRequestHandler((_contents, permission, answer, details) => {
      answer(URL.canParse(details.requestingUrl) && allowed(permission, details.requestingUrl));
    });
    session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) => URL.canParse(origin) && allowed(permission, origin));
    protocol.handle(new URL(config.SCREENS).protocol.slice(0, -1), serveScreen);
    answerScreens();
    buildMenu();
    createWindow();
    if (SELF_CHECK) selfCheck();
    else startUpdates();
  });
}
