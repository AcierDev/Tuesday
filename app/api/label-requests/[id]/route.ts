import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asAdmin, asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { closeLabelRequest, moveLabelRequest } from "@/lib/label-requests/requests";
import { labelRequestStore } from "@/lib/label-requests/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HTTP_CONFLICT = 409;
type Context = { params: Promise<{ id: string }> };

/** The Mac app marks a request as taken, sent, or put back. The id is the request's. */
export const PATCH = (request: Request, { params }: Context) => asAdmin(request, async () => {
  const { action } = ((await request.json()) ?? {}) as { action?: unknown };
  const moved = await moveLabelRequest(labelRequestStore(), (await params).id, action);
  return moved ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : fail("Another Mac already has this request.", HTTP_CONFLICT);
});

/** Takes a request back. The id is the order's. */
export const DELETE = (request: Request, { params }: Context) => asPerson(request, async (viewer) => {
  const closed = await closeLabelRequest(labelRequestStore(), (await params).id, isAdmin(viewer));
  return closed ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : fail("There is no open request.", HTTP.notFound);
});
