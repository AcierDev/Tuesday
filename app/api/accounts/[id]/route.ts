import { NextResponse } from "next/server";
import { removeAccount, summarize, updateAccount } from "@/lib/accounts/admin";
import { asAdmin, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { accountStore } from "@/lib/accounts/store";
import { tidyCopy } from "@/lib/phone-link/staff";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const missing = () => fail("That account no longer exists.", HTTP.notFound);

export const PATCH = (request: Request, { params }: Context) => asAdmin(request, async () => {
  const { id } = await params, before = await accountStore().findById(id);
  const account = await updateAccount(accountStore(), id, await request.json());
  if (account) await tidyCopy(phoneLinkStore, before, account);
  return account ? NextResponse.json({ account: summarize(account) }, { headers: NO_STORE }) : missing();
});

export const DELETE = (request: Request, { params }: Context) => asAdmin(request, async () => {
  const { id } = await params, before = await accountStore().findById(id);
  if (!(await removeAccount(accountStore(), id))) return missing();
  await tidyCopy(phoneLinkStore, before, null);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
});
