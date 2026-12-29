const { APP_ID, SITE } = require("./config.cjs");

/** @type {import("electron-builder").Configuration} */
module.exports = {
  appId: APP_ID,
  productName: "Everwood",
  copyright: "Everwood",
  directories: { buildResources: "assets", output: "dist" },
  // An explicit list, so nothing else in this folder can end up in a public download.
  files: ["main.cjs", "preload.cjs", "screens/**", "policy.cjs", "config.cjs", "offline.html", "package.json"],
  electronLanguages: ["en-US"],
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableCookieEncryption: true,
    onlyLoadAppFromAsar: true,
  },
  win: {
    target: [{ target: "nsis", arch: ["x64"] }],
    icon: "assets/icon.ico",
  },
  // One click, for the current user only: no administrator password.
  nsis: { oneClick: true, perMachine: false, artifactName: "Everwood-Setup-${version}.${ext}" },
  // The site passes these on to the released files, so it decides which version people get.
  publish: { provider: "generic", url: `${SITE}/download/windows` },
};
