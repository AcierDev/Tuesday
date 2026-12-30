// Everwood for Windows: the inbox, orders and dashboard in one window, with its own saved sign-in and updates.
// Nothing private is in the installer. The inbox opens only with a code from the owner's Mac. The website decides what each account can open.
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, Notification, powerMonitor, protocol, safeStorage, screen, session, shell, WebContentsView } = require("electron");
const { readFileSync, writeFileSync } = require("node:fs");
const { readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const config = require("./config.cjs");
const { apiAddress, destination, fileName, screenFile, usableBounds } = require("./policy.cjs");

// Test copies can point at a local site. The installed app always uses the live one.
const SITE = (!app.isPackaged && process.env.EVERWOOD_SITE) || config.SITE;
const SELF_CHECK = process.argv.find((value) => value.startsWith("--self-check="))?.split("=")[1];
/** Used by the build to try the unattended update without waiting for the computer to be idle. */
const QUIET_FLAG = "--update-quiet-s=", quietFlag = process.argv.find((one) => one.startsWith(QUIET_FLAG));
/** The build's update test waits seconds instead of minutes. */
const QUIET_S = quietFlag ? Number(quietFlag.slice(QUIET_FLAG.length)) : config.UPDATE_QUIET_S, QUIET_CHECK_MS = quietFlag ? 1000 : config.UPDATE_QUIET_CHECK_MS;
const SCREENS = path.join(__dirname, "screens");
const OFFLINE_PAGE = path.join(__dirname, "offline.html");
const ABORTED = -3; // Chromium's code for a page load replaced by another one.
const windowFile = () => path.join(app.getPath("userData"), "window.json");
const updateFile = () => path.join(app.getPath("userData"), "update.json");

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
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf", ".webp": "image/webp", ".mjs": "text/javascript" };
/** The one sheet being printed, served from memory at its own address. */
const PRINT_HOST = "print";
let printing = "";
async function serveScreen(request) {
  if (new URL(request.url).host === PRINT_HOST) {
    return new Response(printing, { headers: { "Content-Type": TYPES[".html"], "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:" } });
  }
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

/** Changes on their way to the site. An update waits for them. */
let saving = 0;
async function askSite(route, method, ...rest) {
  if (method === "GET") return askOnce(route, method, ...rest);
  saving++;
  try { return await askOnce(route, method, ...rest); } finally { saving--; }
}
async function askOnce(route, method, body, { type, bearer, binary } = {}) {
  const url = apiAddress(route, SITE);
  if (!url) throw new Error("Not a dashboard address.");
  const long = binary || body instanceof Uint8Array || (body !== undefined && type);
  const answer = await net.fetch(url, {
    method, credentials: "include", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(long ? config.LONG_REQUEST_MS : config.REQUEST_MS),
    headers: { ...(body === undefined ? {} : { "Content-Type": type ?? "application/json" }), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    ...(body === undefined ? {} : { body }),
  });
  if (binary && answer.ok) return { status: answer.status, text: "", bytes: new Uint8Array(await answer.arrayBuffer()) };
  return { status: answer.status, text: await answer.text() };
}

/** Hears about other people's changes to orders as they happen. */
let listening = null;
function listen(on) {
  if (!on) { listening?.abort(); listening = null; return; }
  if (listening) return;
  const stop = new AbortController();
  listening = stop;
  void (async () => {
    while (!stop.signal.aborted) {
      const idle = new AbortController();
      let timer;
      const alive = () => { clearTimeout(timer); timer = setTimeout(() => idle.abort(), config.CHANGES.idleMs); };
      try {
        alive();
        const answer = await net.fetch(new URL(config.CHANGES.path, SITE).href, { credentials: "include", cache: "no-store", redirect: "error", signal: AbortSignal.any([stop.signal, idle.signal]) });
        if (answer.ok) {
          // Anything that changed while disconnected.
          main?.webContents.send("changes");
          const words = new TextDecoder();
          for await (const part of answer.body) { alive(); if (words.decode(part, { stream: true }).includes("data:")) main?.webContents.send("changes"); }
        }
      } catch {
        // Connects again below.
      }
      clearTimeout(timer);
      await new Promise((done) => setTimeout(done, config.CHANGES.reconnectMs));
    }
  })();
}

/** Prints one page of the app's own HTML. A copy that isn't installed saves a PDF and never reaches a printer. */
const POINTS = 72, MICRONS = 25_400;
let printLine = Promise.resolve();
function printHtml(html, { width, height, margin, own }) {
  const work = printLine.then(async () => {
    printing = String(html);
    const sheet = new BrowserWindow({ show: false, webPreferences: { ...WEB_PREFERENCES, javascript: false } });
    try {
      const loaded = sheet.loadURL(`${new URL(config.SCREENS).protocol}//${PRINT_HOST}/`);
      await Promise.race([loaded, new Promise((_done, fail) => setTimeout(() => fail(new Error("The page took too long to get ready.")), config.PRINT_LOAD_MS))]);
      if (!app.isPackaged) {
        const pdf = await sheet.webContents.printToPDF({ printBackground: true, pageSize: { width: width / POINTS, height: height / POINTS }, margins: { top: margin / POINTS, bottom: margin / POINTS, left: margin / POINTS, right: margin / POINTS } });
        await writeFile(process.env.EVERWOOD_PRINT_TO || path.join(app.getPath("userData"), "last-print.pdf"), pdf);
        return;
      }
      const microns = (points) => Math.round(points / POINTS * MICRONS);
      await new Promise((done, fail) => sheet.webContents.print({ printBackground: true, ...(own ? { usePrinterDefaultPageSize: true } : { pageSize: { width: microns(width), height: microns(height) } }), margins: margin ? { marginType: "custom", top: margin, bottom: margin, left: margin, right: margin } : { marginType: "none" } },
        (ok, reason) => (ok || /cancel/i.test(reason) ? done() : fail(new Error(reason)))));
    } finally {
      printing = "";
      sheet.destroy();
    }
  });
  printLine = work.catch(() => undefined);
  return work;
}

async function saveFile(name, bytes) {
  const { canceled, filePath } = await dialog.showSaveDialog(main, { defaultPath: path.join(app.getPath("downloads"), fileName(name)) });
  if (canceled || !filePath) return false;
  await writeFile(filePath, bytes);
  return true;
}

/** A Windows alert. Pressing it opens the app and says which one it was. */
function notify({ title, body, tag }) {
  if (!Notification.isSupported()) return;
  const alert = new Notification({ title: String(title), body: String(body) });
  alert.on("click", () => { showMain(); if (tag) main?.webContents.send("alert", tag); });
  alert.show();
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
  notify({ title: "New customer message", body: "Open Everwood to read it.", tag: "inbox" });
}

const ACTIONS = {
  readSecret: (name) => readSecrets()[name] ?? null,
  saveSecret: (name, value) => writeSecrets({ [name]: value }),
  removeSecret: (name) => writeSecrets({ [name]: undefined }),
  request: askSite,
  listen,
  print: printHtml,
  saveFile,
  notify,
  copy: (text) => clipboard.writeText(String(text)),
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
    listen(false);
    newsAt = "";
    await session.defaultSession.clearStorageData({ origin: SITE });
    await session.defaultSession.clearStorageData({ storages: ["cookies"] });
    await session.defaultSession.clearCache();
  },
  openLink: (url) => { if (url === config.SAW || (destination(url, SITE) !== "block" && /^(https|mailto):/.test(url))) openOutside(url); },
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
    titleBarStyle: "hidden",
    ...(process.platform === "darwin" ? {} : { titleBarOverlay: config.TITLE_BAR }),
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
  main.on("closed", () => { listen(false); main = null; page = null; });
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

/** True when nobody would lose anything: no one at the computer, nothing being saved or printed, no form or typed words left open. */
async function isQuiet() {
  const idle = powerMonitor.getSystemIdleTime();
  if (idle < QUIET_S || saving || printing || BrowserWindow.getAllWindows().length > 1) return false;
  // Something left open for hours doesn't hold up the update any longer.
  if (idle >= config.UPDATE_IDLE_S) return true;
  // The website's own pages can't say whether something was typed in them.
  if (page) return false;
  const busy = await main?.webContents.executeJavaScript("window.everwoodBusy?.() ?? false").catch(() => true);
  return !busy && !saving && !printing && powerMonitor.getSystemIdleTime() >= QUIET_S;
}
/** An update that didn't take isn't tried again right away, or the app would keep restarting. */
function triedLately(version) {
  try {
    const last = JSON.parse(readFileSync(updateFile(), "utf8"));
    return last.version === version && Date.now() - last.at < config.UPDATE_RETRY_MS;
  } catch {
    return false;
  }
}
async function installWhenQuiet() {
  if (!readyVersion || triedLately(readyVersion) || !(await isQuiet())) return;
  try {
    writeFileSync(updateFile(), JSON.stringify({ version: readyVersion, at: Date.now() }));
  } catch {
    return;
  }
  ACTIONS.installUpdate();
}

function startUpdates() {
  if (!app.isPackaged || SELF_CHECK) return;
  ({ autoUpdater: updater } = require("electron-updater"));
  updater.autoInstallOnAppQuit = true;
  updater.on("error", () => undefined);
  // It installs by itself at a quiet moment, or when the app closes or someone presses Update ready.
  updater.on("update-downloaded", ({ version }) => {
    readyVersion = version;
    main?.webContents.send("update", version);
  });
  setInterval(() => void installWhenQuiet(), QUIET_CHECK_MS);
  void checkForUpdates(false);
  setInterval(() => void checkForUpdates(false), config.UPDATE_CHECK_MS);
}

/** The Mac app's menus, with Ctrl in place of Command. */
function buildMenu() {
  const item = (label, name, accelerator) => ({ label, accelerator: accelerator && `CmdOrCtrl+${accelerator}`, click: () => main?.webContents.send("menu", name) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "File", submenu: [
      item("New task…", "new-task", "N"), item("Today", "today", "2"), item("Tasks", "tasks", "3"), item("Activity", "activity", "4"), item("Dashboard", "dashboard", "8"), item("Custom orders", "custom", "9"),
      { type: "separator" }, item("Mail setup…", "setup", ","), item("Check for new messages", "reload", "R"), { type: "separator" }, { role: "quit" },
    ] },
    { role: "editMenu" },
    { label: "Conversation", submenu: [
      item("Search", "search", "F"), item("Previous thread", "previous", "Up"), item("Next thread", "next", "Down"), item("Mark as read", "read", "E"), item("Open original", "original", "O"),
      item("All threads", "all", "0"), item("Inbox", "inbox", "1"),
    ] },
    { label: "Shops", submenu: [item("Shopify Inbox", "shop-shopify", "5"), item("EverwoodUS Messages", "shop-everwood", "6"), item("WoodForm Messages", "shop-woodform", "7")] },
    { label: "View", submenu: [
      { label: "Back", accelerator: "Alt+Left", click: () => ACTIONS.pageBack() },
      { label: "Reload this page", accelerator: "CmdOrCtrl+Shift+R", click: () => (page ?? main)?.webContents.reload() }, { type: "separator" },
      { role: "resetZoom", accelerator: "CmdOrCtrl+Shift+0" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" },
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
