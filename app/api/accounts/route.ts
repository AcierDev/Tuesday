import { NextResponse } from "next/server";
import { AREAS } from "@/lib/accounts/access-map";
import { AccountInputError, createAccount, summarize } from "@/lib/accounts/admin";
import { asAdmin, HTTP, NO_STORE } from "@/lib/accounts/http";
import { accountStore } from "@/lib/accounts/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (request: Request) => asAdmin(request, async () => {
  const [accounts, settings] = await Promise.all([accountStore().list(), accountStore().readSettings()]);
  // The Mac app draws its access switches from this list.
  const areas = AREAS.map(({ id, label, detail, employeeDefault }) => ({ id, label, detail, employeeDefault }));
  return NextResponse.json({ accounts: accounts.map(summarize), settings, areas }, { headers: NO_STORE });
});

export const POST = (request: Request) => asAdmin(request, async () =>
  NextResponse.json({ account: summarize(await createAccount(accountStore(), await request.json())) }, { status: HTTP.created, headers: NO_STORE }));

/** Turns the shared site password on or off. */
export const PATCH = (request: Request) => asAdmin(request, async () => {
  const body: { sharedPassword?: unknown } | null = await request.json();
  if (typeof body?.sharedPassword !== "boolean") throw new AccountInputError("Invalid request.");
  const settings = { sharedPassword: body.sharedPassword };
  await accountStore().writeSettings(settings);
  return NextResponse.json({ settings }, { headers: NO_STORE });
});
