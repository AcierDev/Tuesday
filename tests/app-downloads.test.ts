import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "../app/download/[platform]/[file]/route";
import { isBarePath } from "../lib/app-boot";
import { APP_RELEASES, downloadHref, isDesktopApp, releaseFileUrl } from "../lib/app-downloads";
import { middleware } from "../middleware";
import windowsApp from "../windows/package.json";

const ORIGIN = "http://localhost:3000";
const ask = (platform: string, file: string) => GET(new Request(ORIGIN), { params: Promise.resolve({ platform, file }) });

test("anyone can open the download page, and nothing beside it", async () => {
  process.env.SITE_ACCESS_SECRET = "downloads-test-secret";
  for (const path of ["/download", "/download/windows/latest.yml"]) {
    assert.equal((await middleware(new NextRequest(`${ORIGIN}${path}`))).headers.get("location"), null, path);
    assert.equal(isBarePath(path), true, path);
  }
  for (const path of ["/downloads", "/download-orders", "/orders"]) {
    assert.match((await middleware(new NextRequest(`${ORIGIN}${path}`))).headers.get("location") ?? "", /\/access\?/, path);
    assert.equal(isBarePath(path), false, path);
  }
});

test("only files of the current release are passed on", async () => {
  for (const platform of ["mac", "windows"] as const) {
    const release = APP_RELEASES[platform];
    assert.ok(release);
    assert.equal(downloadHref(platform, release), `/download/${platform}/${release.file}`);
    for (const file of release.files) {
      const response = await ask(platform, file);
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), `${release.base}/${file}`);
    }
  }
  for (const [platform, file] of [["windows", "../secret"], ["windows", "Everwood-Setup-0.0.1.exe"], ["mac", "latest.yml"], ["linux", "latest.yml"], ["constructor", "name"]] as const) {
    assert.equal((await ask(platform, file)).status, 404, `${platform}/${file}`);
  }
});

test("a platform with no release has no download", () => {
  assert.equal(releaseFileUrl("mac", "latest.yml", { mac: null, windows: null }), null);
});

test("the site offers the version that is in the Windows folder", () => {
  assert.equal(APP_RELEASES.windows?.version, windowsApp.version);
});

test("the desktop app is recognized", () => {
  assert.equal(isDesktopApp("Mozilla/5.0 Chrome/142 Safari/537.36 EverwoodApp/1.0.0"), true);
  assert.equal(isDesktopApp("Mozilla/5.0 Chrome/142 Safari/537.36"), false);
});
