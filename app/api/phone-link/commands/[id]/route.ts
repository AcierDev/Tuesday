import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, NO_STORE } from "@/lib/accounts/http";
import { readId } from "@/lib/phone-link/link";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Takes back a request the Mac hasn't picked up. `ok` is false once it has. */
export const DELETE = (request: Request, context: { params: Promise<{ id: string }> }) => asPerson(request, async (viewer) => {
  const id = readId((await context.params).id);
  const ok = await phoneLinkStore().move(viewer.id, id, "waiting", "canceled", new Date().toISOString());
  return NextResponse.json({ ok }, { headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
