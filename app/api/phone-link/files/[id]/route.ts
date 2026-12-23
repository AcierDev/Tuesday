import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/accounts/access-map";
import { asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { PHONE_LINK_LIMITS } from "@/lib/phone-link/config";
import { readId } from "@/lib/phone-link/link";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const REFUSAL = "Only an admin account can do this.";

/** A sealed picture or file, as text so every phone reads it the same way. */
export const GET = (request: Request, context: Context) => asPerson(request, async (viewer) => {
  const data = await phoneLinkStore().file(viewer.id, readId((await context.params).id));
  if (!data) return fail("That file isn’t here yet.", HTTP.notFound);
  return NextResponse.json({ data: data.toString("base64") }, { headers: NO_STORE });
}, isAdmin, REFUSAL);

export const PUT = (request: Request, context: Context) => asPerson(request, async (viewer) => {
  const id = readId((await context.params).id);
  if (Number(request.headers.get("content-length") ?? 0) > PHONE_LINK_LIMITS.maxFileBytes) return fail("That file is too large.", HTTP.tooLarge);
  const data = Buffer.from(await request.arrayBuffer());
  if (!data.length || data.length > PHONE_LINK_LIMITS.maxFileBytes) return fail("That file is too large.", HTTP.tooLarge);
  const store = phoneLinkStore();
  if (!(await store.meta(viewer.id))) return fail("Connect a phone first.", HTTP.notFound);
  if ((await store.countFiles(viewer.id)) >= PHONE_LINK_LIMITS.maxFiles) return fail("There are too many files.", HTTP.tooLarge);
  await store.saveFile(viewer.id, id, data);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}, isAdmin, REFUSAL);
