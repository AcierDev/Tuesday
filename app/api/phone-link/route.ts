import { NextResponse } from "next/server";
import { asPerson, NO_STORE } from "@/lib/accounts/http";
import { isAdmin } from "@/lib/accounts/access-map";
import { readLink } from "@/lib/phone-link/link";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The phone's copy of the owner's own mailbox. One admin never sees another's. */
export const GET = (request: Request) => asPerson(request, async (viewer) => {
  const since = Number(new URL(request.url).searchParams.get("since") ?? 0);
  return NextResponse.json(await readLink(phoneLinkStore(), viewer.id, Number.isSafeInteger(since) && since > 0 ? since : 0), { headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");

/** Disconnects every phone and removes the copy. */
export const DELETE = (request: Request) => asPerson(request, async (viewer) => {
  await phoneLinkStore().wipe(viewer.id);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
