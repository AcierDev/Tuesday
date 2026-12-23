import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, setSessionCookie } from "@/lib/accounts/cookie";
import { homePath, type Viewer } from "@/lib/accounts/access-map";
import { ACCOUNT_LIMITS } from "@/lib/accounts/config";
import { verifyPassword } from "@/lib/accounts/password";
import { createAccountToken, viewerOf } from "@/lib/accounts/session";
import { accountStore } from "@/lib/accounts/store";
import { createAccessToken, MILLISECONDS_PER_SECOND, passwordMatches } from "@/lib/site-access";
import { siteAccessPassword, siteAccessSecret } from "@/lib/site-access-config";
import { createSiteAccessLimiter, siteAccessClient } from "@/lib/site-access-rate-limit";

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVICE_UNAVAILABLE = 503;
const MILLISECONDS_PER_MINUTE = 60_000;

const limiter = createSiteAccessLimiter();

export async function POST(request: NextRequest) {
  const password = siteAccessPassword();
  const secret = siteAccessSecret();
  if (!password || !secret) {
    console.error("Site access is not configured: set SITE_ACCESS_PASSWORD and SITE_ACCESS_SECRET.");
    return NextResponse.json({ error: "Site access is not configured." }, { status: HTTP_SERVICE_UNAVAILABLE });
  }

  const client = siteAccessClient(request);
  const retryAfterMs = limiter.retryAfterMs(client);
  if (retryAfterMs > 0) {
    const minutes = Math.ceil(retryAfterMs / MILLISECONDS_PER_MINUTE);
    return NextResponse.json(
      { error: `Too many incorrect attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` },
      { status: HTTP_TOO_MANY_REQUESTS, headers: { "Retry-After": String(Math.ceil(retryAfterMs / MILLISECONDS_PER_SECOND)) } }
    );
  }

  let body: { username?: unknown; password?: unknown };
  try {
    body = (await request.json()) ?? {};
  } catch {
    return NextResponse.json({ error: "Enter the password." }, { status: HTTP_BAD_REQUEST });
  }
  const supplied = typeof body.password === "string" && body.password.length <= ACCOUNT_LIMITS.maxPasswordLength ? body.password : "";
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";

  let token: string | null = null;
  let viewer: Viewer = { kind: "shared" };
  try {
    if (username) {
      const account = await accountStore().findByUsername(username);
      const correct = await verifyPassword(supplied, account?.active ? account.passwordHash : undefined);
      if (account && correct) {
        token = await createAccountToken(account, secret);
        viewer = viewerOf(account);
      }
    } else if (await passwordMatches(supplied, password)) {
      if (!(await accountStore().readSettings()).sharedPassword) {
        return NextResponse.json({ error: "The site password is turned off. Sign in with your username." }, { status: HTTP_FORBIDDEN });
      }
      token = await createAccessToken(secret);
    }
  } catch (error) {
    console.error(`Could not check a sign-in: ${error instanceof Error ? error.name : "unknown error"}`);
    return NextResponse.json({ error: "Could not check your sign-in. Try again in a moment." }, { status: HTTP_SERVICE_UNAVAILABLE });
  }
  if (!token) {
    limiter.recordFailure(client);
    return NextResponse.json({ error: username ? "Incorrect username or password." : "Incorrect password." }, { status: HTTP_UNAUTHORIZED });
  }
  limiter.recordSuccess(client);

  const response = NextResponse.json({ ok: true, home: homePath(viewer) });
  setSessionCookie(response, token);
  return response;
}

/** Signs this browser out. */
export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
