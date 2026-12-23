import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, HTTP, NO_STORE } from "@/lib/accounts/http";
import { addDevice } from "@/lib/phone-link/link";
import { pushSettings } from "@/lib/phone-link/push";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** `push` says whether this server can send alerts. If not, the phone checks by itself. */
export const POST = (request: Request) => asPerson(request, async (viewer) => {
  await addDevice(phoneLinkStore(), viewer.id, await request.json());
  return NextResponse.json({ push: !!pushSettings() }, { status: HTTP.created, headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
export const DELETE = (request: Request) => asPerson(request, async (viewer) => {
  const { token } = await request.json();
  if (typeof token === "string") await phoneLinkStore().removeDevice(viewer.id, token);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
