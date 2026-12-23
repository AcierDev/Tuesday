import type { NextResponse } from "next/server";
import { MILLISECONDS_PER_SECOND, SITE_ACCESS_COOKIE, SITE_ACCESS_DURATION_MS } from "../site-access";

const EXPIRED = 0;
const options = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
});

export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(SITE_ACCESS_COOKIE, token, { ...options(), maxAge: SITE_ACCESS_DURATION_MS / MILLISECONDS_PER_SECOND });
}
export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SITE_ACCESS_COOKIE, "", { ...options(), maxAge: EXPIRED });
}
