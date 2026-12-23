import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { labelOrder } from "@/lib/label-requests/order";
import { addLabelRequest, LABEL_REQUEST_LIMITS } from "@/lib/label-requests/requests";
import { labelRequestStore } from "@/lib/label-requests/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Messages about one order, or for an admin's Mac, everything waiting to be sent. */
export const GET = (request: Request) => asPerson(request, async (viewer) => {
  const orderId = new URL(request.url).searchParams.get("orderId");
  if (orderId) return NextResponse.json({ requests: await labelRequestStore().forOrder(orderId) }, { headers: NO_STORE });
  if (!isAdmin(viewer)) return fail("Only an admin account can do this.", HTTP.forbidden);
  return NextResponse.json({ requests: await labelRequestStore().waiting(LABEL_REQUEST_LIMITS.maxListed) }, { headers: NO_STORE });
});

export const POST = (request: Request) => asPerson(request, async (viewer) => {
  const raw = await request.text();
  if (raw.length > LABEL_REQUEST_LIMITS.maxBodyBytes) return fail("That message is too long.", HTTP.tooLarge);
  const body = (JSON.parse(raw) ?? {}) as { orderId?: unknown; kind?: unknown; text?: unknown };
  const found = typeof body.orderId === "string" ? await labelOrder(body.orderId) : null;
  if (!found) return fail("That order wasn’t found.", HTTP.notFound);
  const saved = await addLabelRequest(labelRequestStore(), { ...found, kind: body.kind, text: body.text, person: viewer });
  return NextResponse.json({ request: saved }, { status: HTTP.created, headers: NO_STORE });
});
