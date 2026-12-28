import { isDownloadPath } from "./app-downloads";

export const SITE_ACCESS_PATH = "/access";

export const NO_ACCESS_PATH = "/no-access";
/** Pages without navigation or order data. */
export const isBarePath = (path: string | null | undefined) =>
  path === SITE_ACCESS_PATH || path === NO_ACCESS_PATH || (!!path && isDownloadPath(path));

// Stores start loading protected data when their modules load. Skip that on
// the server and on the password page (signing in does a full page load, so
// the stores boot normally afterwards).
export function shouldBootAppData(): boolean {
  return typeof window !== "undefined" && !isBarePath(window.location?.pathname);
}
