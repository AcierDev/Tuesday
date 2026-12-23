import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, NO_STORE } from "@/lib/accounts/http";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A small answer for a phone that checks in the background. */
export const GET = (request: Request) => asPerson(request, async (viewer) => {
  const meta = await phoneLinkStore().meta(viewer.id);
  return NextResponse.json({ generation: meta?.generation ?? null, newsAt: meta?.newsAt ?? null }, { headers: NO_STORE });
}, isAdmin, "Only an admin account can do this.");
