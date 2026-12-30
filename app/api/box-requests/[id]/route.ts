import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asAdmin, asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { cancelBoxRequest, moveBoxRequest, reportBoxResult } from "@/lib/box-requests/requests";
import { boxRequestStore } from "@/lib/box-requests/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HTTP_CONFLICT = 409;
type Context = { params: Promise<{ id: string }> };

/** The Mac app marks a request as taken, sent, or put back, and reports what the Box Making chat said. */
export const PATCH = (request: Request, { params }: Context) => asAdmin(request, async () => {
  const { action, result } = ((await request.json()) ?? {}) as { action?: unknown; result?: unknown };
  if (action === "report") {
    const outcome = await reportBoxResult(boxRequestStore(), (await params).id, result);
    if (outcome === "missing") return fail("That request wasn’t found.", HTTP.notFound);
    return outcome === "saved" ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : fail("There is already a newer result.", HTTP_CONFLICT);
  }
  const moved = await moveBoxRequest(boxRequestStore(), (await params).id, action);
  return moved ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : fail("Another Mac already has this request.", HTTP_CONFLICT);
});

export const DELETE = (request: Request, { params }: Context) => asPerson(request, async (viewer) => {
  const canceled = await cancelBoxRequest(boxRequestStore(), (await params).id, viewer, isAdmin(viewer));
  return canceled ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : fail("That request wasn’t found.", HTTP.notFound);
});
