import { after, NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { PHONE_LINK_LIMITS } from "@/lib/phone-link/config";
import { syncMac } from "@/lib/phone-link/link";
import { alertPhones } from "@/lib/phone-link/push";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HTTP_CONFLICT = 409;

export const POST = (request: Request) => asPerson(request, async (viewer) => {
  const raw = await request.text();
  if (raw.length > PHONE_LINK_LIMITS.maxSyncLength) return fail("That is too large.", HTTP.tooLarge);
  const answer = await syncMac(phoneLinkStore(), viewer.id, JSON.parse(raw));
  // Alerts go out after the answer, so a slow Apple never holds up the Mac.
  if (answer.ok && answer.news) after(() => alertPhones(phoneLinkStore(), viewer.id));
  return NextResponse.json(answer, { status: answer.ok ? 200 : HTTP_CONFLICT, headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
