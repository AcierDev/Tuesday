const assert = require("node:assert/strict");
const { readdirSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const builder = require("../electron-builder.cjs");
const { SITE } = require("../config.cjs");
const { apiAddress, destination, fileName, screenFile, usableBounds } = require("../policy.cjs");

test("only the dashboard opens in the main window", () => {
  assert.equal(destination(`${SITE}/orders`, SITE), "app");
  for (const url of ["https://www.etsy.com/x", "http://everwoodpanel.com/", "http://192.168.1.228", "mailto:a@example.com",
    "https://everwoodpanel.com.example.com/", "https://everwoodpanel.com@example.com/"]) assert.equal(destination(url, SITE), "browser", url);
  for (const url of ["file:///C:/Windows", "javascript:alert(1)", "ms-settings:", "data:text/html,x", "about:blank", "nonsense"]) {
    assert.equal(destination(url, SITE), "block", url);
  }
});

test("popups can print labels and finish Etsy's sign-in", () => {
  const popup = (url) => destination(url, SITE, { popup: true });
  for (const url of ["about:blank", `blob:${SITE}/0a1b`, `${SITE}/api/shipping/pdf/x`, "https://www.etsy.com/oauth/connect"]) assert.equal(popup(url), "app", url);
  assert.equal(popup("blob:https://example.com/0a1b"), "block");
  assert.equal(popup("https://etsy.com.example.com/"), "browser");
});

test("a window saved on a missing screen opens in the normal place", () => {
  const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }];
  const saved = { x: 10, y: 10, width: 800, height: 600 };
  assert.deepEqual(usableBounds({ ...saved, maximized: true }, screens), saved);
  for (const bad of [null, {}, { ...saved, x: 5000 }, { ...saved, y: -900 }, { ...saved, width: "8" }]) assert.equal(usableBounds(bad, screens), null);
});

test("the installer carries only the app's own files", () => {
  assert.deepEqual([...builder.files].sort(), ["config.cjs", "main.cjs", "offline.html", "package.json", "policy.cjs", "preload.cjs", "screens/**"]);
  const root = readdirSync(path.join(__dirname, ".."));
  assert.ok(!root.some((name) => name.startsWith(".env")));
});

test("the screens can only ask the dashboard for its own data", () => {
  assert.equal(apiAddress("/api/items?fields=a", SITE), `${SITE}/api/items?fields=a`);
  for (const bad of ["https://example.com/api/x", "//example.com/api/x", "/orders", "/api/../access", "api/items", undefined, "/api/\\..\\..\\access"]) assert.equal(apiAddress(bad, SITE), null, String(bad));
});

test("the app's own address only opens its screens", () => {
  const folder = path.resolve("screens");
  assert.equal(screenFile("everwood://app/", folder), path.join(folder, "index.html"));
  assert.equal(screenFile("everwood://app/assets/a.js", folder), path.join(folder, "assets", "a.js"));
  assert.equal(screenFile("everwood://app/%2e%2e%2fmain.cjs", folder), null);
  assert.equal(screenFile("everwood://app/..%2f..%2fsecrets.json", folder), null);
});

test("a suggested file name can't point at another folder", () => {
  assert.equal(fileName("Label 12.pdf"), "Label 12.pdf");
  assert.equal(fileName("../../a:b.pdf"), "_.._a_b.pdf");
  assert.equal(fileName("..."), "Everwood");
});
