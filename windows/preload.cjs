// The only things the app's own screens can ask of Windows. Dashboard pages don't get this file.
const { contextBridge, ipcRenderer } = require("electron");

const ask = (name) => (...values) => ipcRenderer.invoke(name, ...values);
contextBridge.exposeInMainWorld("everwood", {
  ...Object.fromEntries(["readSecret", "saveSecret", "removeSecret", "request", "showPage", "hidePage", "reloadPage", "pageBack",
    "forgetSite", "openLink", "sawNews", "installUpdate"].map((name) => [name, ask(name)])),
  onUpdate: (heard) => ipcRenderer.on("update", (_event, version) => heard(version)),
  onExpired: (heard) => ipcRenderer.on("expired", () => heard()),
});
