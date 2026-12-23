import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { PHONE_LINK_LIMITS } from "@/lib/phone-link/config";
import { addCommand } from "@/lib/phone-link/link";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const ENVELOPE_LENGTH = 1_000;

export const POST = (request: Request) => asPerson(request, async (viewer) => {
  const raw = await request.text();
  if (raw.length > PHONE_LINK_LIMITS.maxCommandLength + ENVELOPE_LENGTH) return fail("That is too large.", HTTP.tooLarge);
  return NextResponse.json(await addCommand(phoneLinkStore(), viewer.id, JSON.parse(raw)), { status: HTTP.created, headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
