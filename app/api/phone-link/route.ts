import { NextResponse } from "next/server";
import { asPerson, NO_STORE } from "@/lib/accounts/http";
import { accountStore } from "@/lib/accounts/store";
import { isAdmin, macAreas, readsMac } from "@/lib/accounts/access-map";
import { readLink } from "@/lib/phone-link/link";
import { staffPerson } from "@/lib/phone-link/staff";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The phone's copy of the owner's own mailbox. One admin never sees another's. An employee reads the copy made for them. */
export const GET = (request: Request) => asPerson(request, async (viewer) => {
  const since = Number(new URL(request.url).searchParams.get("since") ?? 0);
  const areas = isAdmin(viewer) ? undefined : macAreas(viewer.areas);
  // An employee's computer hears here which sections are on.
  return NextResponse.json({ ...await readLink(phoneLinkStore(), viewer.id, Number.isSafeInteger(since) && since > 0 ? since : 0, areas), ...(areas ? { areas } : {}) }, { headers: NO_STORE });
}, readsMac, "Your account can't open this.");

/** Disconnects every phone and removes the copy. With ?for= it is one employee's copy. */
export const DELETE = (request: Request) => asPerson(request, async (viewer) => {
  const person = new URL(request.url).searchParams.get("for");
  // Someone who may see nothing has no copy left to remove.
  const owner = person === null ? viewer.id : (await staffPerson(accountStore(), person))?.id;
  if (owner) await phoneLinkStore().wipe(owner);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
