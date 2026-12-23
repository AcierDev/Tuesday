import type { NextResponse } from "next/server";
import { MILLISECONDS_PER_SECOND, SITE_ACCESS_COOKIE, SITE_ACCESS_DURATION_MS } from "../site-access";
import { ACCOUNT_TIMING } from "./config";
import { isAccountToken } from "./session";

const EXPIRED = 0;
const options = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
});

export function setSessionCookie(response: NextResponse, token: string) {
  const lifetimeMs = isAccountToken(token) ? ACCOUNT_TIMING.sessionMs : SITE_ACCESS_DURATION_MS;
  response.cookies.set(SITE_ACCESS_COOKIE, token, { ...options(), maxAge: lifetimeMs / MILLISECONDS_PER_SECOND });
}
export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SITE_ACCESS_COOKIE, "", { ...options(), maxAge: EXPIRED });
}
