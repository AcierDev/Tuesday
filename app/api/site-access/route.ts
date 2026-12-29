import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, setKnownDeviceCookie, setSessionCookie } from "@/lib/accounts/cookie";
import { homePath, type Viewer } from "@/lib/accounts/access-map";
import { ACCOUNT_LIMITS } from "@/lib/accounts/config";
import { verifyPassword } from "@/lib/accounts/password";
import { createAccountToken, createKnownDeviceToken, isKnownDevice, viewerOf } from "@/lib/accounts/session";
import { createSignInLimits, type SignInAttempt } from "@/lib/accounts/sign-in-limits";
import { accountStore, type AccountRecord } from "@/lib/accounts/store";
import { createAccessToken, MILLISECONDS_PER_SECOND, passwordMatches } from "@/lib/site-access";
import { siteAccessPassword, siteAccessSecret } from "@/lib/site-access-config";
import { siteAccessClient } from "@/lib/site-access-rate-limit";

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVICE_UNAVAILABLE = 503;
const MILLISECONDS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

const limits = createSignInLimits();

function tooManyAttempts(retryAfterMs: number) {
  const minutes = Math.ceil(retryAfterMs / MILLISECONDS_PER_MINUTE);
  const hours = Math.ceil(minutes / MINUTES_PER_HOUR);
  const wait = minutes > MINUTES_PER_HOUR ? `${hours} hours, or ask an admin for a new password` : `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return NextResponse.json(
    { error: `Too many incorrect attempts. Try again in ${wait}.` },
    { status: HTTP_TOO_MANY_REQUESTS, headers: { "Retry-After": String(Math.ceil(retryAfterMs / MILLISECONDS_PER_SECOND)) } }
  );
}

export async function POST(request: NextRequest) {
  const password = siteAccessPassword();
  const secret = siteAccessSecret();
  if (!password || !secret) {
    console.error("Site access is not configured: set SITE_ACCESS_PASSWORD and SITE_ACCESS_SECRET.");
    return NextResponse.json({ error: "Site access is not configured." }, { status: HTTP_SERVICE_UNAVAILABLE });
  }

  const client = siteAccessClient(request);
  const clientRetryAfterMs = limits.clientRetryAfterMs(client);
  if (clientRetryAfterMs > 0) return tooManyAttempts(clientRetryAfterMs);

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
  let signedIn: AccountRecord | null = null;
  let attempt: SignInAttempt | null = null;
  try {
    const account = username ? await accountStore().findByUsername(username) : null;
    const knownDevice = !!account && await isKnownDevice(request, account, secret);
    // Nothing may wait between this check and its count.
    attempt = limits.begin({ client, username, account, knownDevice });
    if (attempt.retryAfterMs > 0) return tooManyAttempts(attempt.retryAfterMs);
    if (username) {
      const correct = await verifyPassword(supplied, account?.active ? account.passwordHash : undefined);
      if (account && correct) {
        token = await createAccountToken(account, secret);
        viewer = viewerOf(account);
        signedIn = account;
      }
    } else if (await passwordMatches(supplied, password)) {
      if (!(await accountStore().readSettings()).sharedPassword) {
        attempt.cancel();
        return NextResponse.json({ error: "The site password is turned off. Sign in with your username." }, { status: HTTP_FORBIDDEN });
      }
      token = await createAccessToken(secret);
    }
  } catch (error) {
    attempt?.cancel();
    console.error(`Could not check a sign-in: ${error instanceof Error ? error.name : "unknown error"}`);
    return NextResponse.json({ error: "Could not check your sign-in. Try again in a moment." }, { status: HTTP_SERVICE_UNAVAILABLE });
  }
  if (!token) {
    return NextResponse.json({ error: username ? "Incorrect username or password." : "Incorrect password." }, { status: HTTP_UNAUTHORIZED });
  }
  attempt.succeed();

  const response = NextResponse.json({ ok: true, home: homePath(viewer) });
  setSessionCookie(response, token);
  if (signedIn) setKnownDeviceCookie(response, signedIn.id, await createKnownDeviceToken(signedIn, secret));
  return response;
}

/** Signs this browser out. */
export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
