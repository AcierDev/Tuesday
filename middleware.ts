import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { canOpen, homePath, NO_ACCESS_PATH, type Viewer } from "@/lib/accounts/access-map";
import { cachedAccountLookup, resolveViewer } from "@/lib/accounts/session";
import { isDownloadPath } from "@/lib/app-downloads";
import { SITE_ACCESS_COOKIE } from "@/lib/site-access";
import { siteAccessSecret } from "@/lib/site-access-config";

const PUBLIC_WEBHOOK_PATHS = new Set(["/api/heartbeat", "/api/webhooks/easypost"]);
// Read-only, secret-free deploy check (commit + build time).
const PUBLIC_READ_PATHS = new Set(["/api/version"]);
// Scheduled jobs listed in vercel.json; each route checks CRON_SECRET itself.
const CRON_PATHS = new Set([
  "/api/backlog-snapshots/cron",
  "/api/debt-snapshots/cron",
  "/api/health-snapshots/cron",
  "/api/stats/delivery-briefing/cron",
]);
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_SERVICE_UNAVAILABLE = 503;

const accounts = cachedAccountLookup();

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isApi = path.startsWith("/api/");
  if (
    path === "/access" ||
    path === "/api/site-access" ||
    // Anyone may get the app. It holds no data until someone signs in.
    isDownloadPath(path) ||
    (request.method === "POST" && PUBLIC_WEBHOOK_PATHS.has(path)) ||
    (request.method === "GET" && PUBLIC_READ_PATHS.has(path)) ||
    CRON_PATHS.has(path)
  ) {
    return NextResponse.next();
  }

  let viewer: Viewer | null;
  try {
    viewer = await resolveViewer(request.cookies.get(SITE_ACCESS_COOKIE)?.value, siteAccessSecret(), accounts);
  } catch (error) {
    console.error(`Could not check site access: ${error instanceof Error ? error.name : "unknown error"}`);
    const message = "Could not check your sign-in. Try again in a moment.";
    return isApi
      ? NextResponse.json({ error: message }, { status: HTTP_SERVICE_UNAVAILABLE })
      : new NextResponse(message, { status: HTTP_SERVICE_UNAVAILABLE });
  }
  if (!viewer) {
    if (isApi) return NextResponse.json({ error: "Site password required." }, { status: HTTP_UNAUTHORIZED });
    const destination = new URL("/access", request.url);
    destination.searchParams.set("next", `${path}${request.nextUrl.search}`);
    return NextResponse.redirect(destination);
  }

  if (path === "/") return NextResponse.redirect(new URL(homePath(viewer), request.url));
  if (!canOpen(viewer, path, request.method)) {
    return isApi
      ? NextResponse.json({ error: "Your account doesn't have access to this." }, { status: HTTP_FORBIDDEN })
      : NextResponse.redirect(new URL(NO_ACCESS_PATH, request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Account lookups use the MongoDB driver, which needs Node.js.
  runtime: "nodejs",
  // Browsers read the app manifest and its icons without the sign-in cookie.
  // Next cuts off a larger upload that is still arriving when this has run, so the
  // phone link's uploads and box pictures skip it. Those routes check who is signed in themselves.
  matcher: ["/((?!api/phone-link/(?:mac|files|commands|device)(?:/|$)|api/box-requests/[^/]+/picture$|_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest$|app-icon/).*)"],
};
