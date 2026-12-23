import { NextResponse } from "next/server";
import { homePath } from "@/lib/accounts/access-map";
import { fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { viewerFromRequest } from "@/lib/accounts/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HTTP_UNAUTHORIZED = 401;

/** Who is signed in, so the page shows only what they can open. */
export async function GET(request: Request) {
  try {
    const viewer = await viewerFromRequest(request);
    if (!viewer) return fail("Sign in first.", HTTP_UNAUTHORIZED);
    return NextResponse.json({ viewer, home: homePath(viewer) }, { headers: NO_STORE });
  } catch {
    return fail("Could not check your sign-in.", HTTP.unavailable);
  }
}
