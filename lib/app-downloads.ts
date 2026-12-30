// The desktop apps offered on /download. Safe to import in the browser: no secrets here.
// A platform with no release says so on the page and has no download link.

export type AppPlatform = "mac" | "windows";
export type AppRelease = {
  version: string;
  /** What people download. */
  file: string;
  /** Everything the app's updater may ask for by name. */
  files: readonly string[];
  /** Where the files are published. */
  base: string;
  /** False until the installer has a signing certificate, so the page explains Windows' warning. */
  signed: boolean;
};

const RELEASES = "https://github.com/AcierDev/Tuesday/releases/download";

// Publish the files first, then change the version here. Going back is changing it back.
const WINDOWS_VERSION = "2.4.4";
const WINDOWS_FILE = `Everwood-Setup-${WINDOWS_VERSION}.exe`;
const MAC_VERSION = "3.49";
const MAC_FILE = `Everwood-${MAC_VERSION}.zip`;

export const APP_RELEASES: Record<AppPlatform, AppRelease | null> = {
  mac: {
    version: MAC_VERSION,
    file: MAC_FILE,
    files: [MAC_FILE, "latest.json"],
    base: `${RELEASES}/mac-v${MAC_VERSION}`,
    signed: true,
  },
  windows: {
    version: WINDOWS_VERSION,
    file: WINDOWS_FILE,
    files: [WINDOWS_FILE, `${WINDOWS_FILE}.blockmap`, "latest.yml"],
    base: `${RELEASES}/windows-v${WINDOWS_VERSION}`,
    signed: false,
  },
};

export const DOWNLOAD_PATH = "/download";
/** The desktop app adds this to its user agent. Same as AGENT in windows/config.cjs. */
const APP_AGENT = "EverwoodApp/";

export const isDownloadPath = (path: string) => path === DOWNLOAD_PATH || path.startsWith(`${DOWNLOAD_PATH}/`);
export const isDesktopApp = (userAgent: string) => userAgent.includes(APP_AGENT);
export const downloadHref = (platform: AppPlatform, release: AppRelease) => `${DOWNLOAD_PATH}/${platform}/${release.file}`;

/** The published address of a file in the current release, or null for anything else. */
export function releaseFileUrl(platform: string, file: string, releases = APP_RELEASES): string | null {
  const release = platform === "mac" || platform === "windows" ? releases[platform] : null;
  return release?.files.includes(file) ? `${release.base}/${file}` : null;
}
