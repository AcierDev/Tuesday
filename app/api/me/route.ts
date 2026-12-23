import { NextResponse } from "next/server";
import { homePath } from "@/lib/accounts/access-map";
import { fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { setSessionCookie } from "@/lib/accounts/cookie";
import { renewedToken, sessionToken, viewerFromRequest } from "@/lib/accounts/session";
import { siteAccessSecret } from "@/lib/site-access-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HTTP_UNAUTHORIZED = 401;

/** Who is signed in, so the page shows only what they can open. */
export async function GET(request: Request) {
  try {
    const viewer = await viewerFromRequest(request);
    if (!viewer) return fail("Sign in first.", HTTP_UNAUTHORIZED);
    const response = NextResponse.json({ viewer, home: homePath(viewer) }, { headers: NO_STORE });
    // People stay signed in for as long as they keep using it.
    const renewed = await renewedToken(sessionToken(request), siteAccessSecret());
    if (renewed) setSessionCookie(response, renewed);
    return response;
  } catch {
    return fail("Could not check your sign-in.", HTTP.unavailable);
  }
}
