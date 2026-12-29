import { after, NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { accountStore } from "@/lib/accounts/store";
import { PHONE_LINK_LIMITS } from "@/lib/phone-link/config";
import { syncMac } from "@/lib/phone-link/link";
import { alertPhones } from "@/lib/phone-link/push";
import { staffPerson } from "@/lib/phone-link/staff";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HTTP_CONFLICT = 409;

/** With ?for= the Mac fills one employee's copy instead of its owner's. */
export const POST = (request: Request) => asPerson(request, async (viewer) => {
  const raw = await request.text();
  if (raw.length > PHONE_LINK_LIMITS.maxSyncLength) return fail("That is too large.", HTTP.tooLarge);
  const id = new URL(request.url).searchParams.get("for"), person = id === null ? null : await staffPerson(accountStore(), id);
  // The reason tells this apart from any other 404: the Mac then forgets that person's key.
  if (id !== null && !person) return NextResponse.json({ error: "That person has none of your Mac's sections.", reason: "no-access" }, { status: HTTP.notFound, headers: NO_STORE });
  const owner = person?.id ?? viewer.id;
  const answer = await syncMac(phoneLinkStore(), owner, JSON.parse(raw), new Date(), person?.areas);
  // Alerts go out after the answer, so a slow Apple never holds up the Mac.
  if (answer.ok && answer.news) after(() => alertPhones(phoneLinkStore(), owner));
  return NextResponse.json(answer, { status: answer.ok ? 200 : HTTP_CONFLICT, headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
