import { NextResponse } from "next/server";
import { removeAccount, summarize, updateAccount } from "@/lib/accounts/admin";
import { asAdmin, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { accountStore } from "@/lib/accounts/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const missing = () => fail("That account no longer exists.", HTTP.notFound);

export const PATCH = (request: Request, { params }: Context) => asAdmin(request, async () => {
  const account = await updateAccount(accountStore(), (await params).id, await request.json());
  return account ? NextResponse.json({ account: summarize(account) }, { headers: NO_STORE }) : missing();
});

export const DELETE = (request: Request, { params }: Context) => asAdmin(request, async () =>
  (await removeAccount(accountStore(), (await params).id)) ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : missing());
