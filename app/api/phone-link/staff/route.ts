import { NextResponse } from "next/server";
import { asAdmin, NO_STORE } from "@/lib/accounts/http";
import { accountStore } from "@/lib/accounts/store";
import { staffPeople } from "@/lib/phone-link/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Which employees get a copy from the Mac, and which sections it may hold. */
export const GET = (request: Request) => asAdmin(request, async () =>
  NextResponse.json({ people: await staffPeople(accountStore()) }, { headers: NO_STORE }));
