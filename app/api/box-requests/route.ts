import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { addBoxRequest, BOX_REQUEST_LIMITS } from "@/lib/box-requests/requests";
import { boxRequestStore } from "@/lib/box-requests/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Recent requests, or with ?waiting=1, what an admin's Mac still has to send. */
export const GET = (request: Request) => asPerson(request, async (viewer) => {
  const waiting = new URL(request.url).searchParams.get("waiting") === "1";
  if (waiting && !isAdmin(viewer)) return fail("Only an admin account can do this.", HTTP.forbidden);
  const requests = await (waiting ? boxRequestStore().waiting(BOX_REQUEST_LIMITS.maxListed) : boxRequestStore().recent(BOX_REQUEST_LIMITS.maxListed));
  return NextResponse.json({ requests }, { headers: NO_STORE });
});

export const POST = (request: Request) => asPerson(request, async (viewer) => {
  const raw = await request.text();
  if (raw.length > BOX_REQUEST_LIMITS.maxBodyBytes) return fail("That message is too long.", HTTP.tooLarge);
  const saved = await addBoxRequest(boxRequestStore(), JSON.parse(raw) ?? {}, viewer);
  return NextResponse.json({ request: saved }, { status: HTTP.created, headers: NO_STORE });
});
