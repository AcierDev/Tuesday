import { NextResponse } from "next/server";
import { isAdmin, macAreas, readsMac } from "@/lib/accounts/access-map";
import { asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { accountStore } from "@/lib/accounts/store";
import { PHONE_LINK_LIMITS } from "@/lib/phone-link/config";
import { readArea, readId } from "@/lib/phone-link/link";
import { staffPerson } from "@/lib/phone-link/staff";
import { phoneLinkStore } from "@/lib/phone-link/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const REFUSAL = "Only an admin account can do this.";

/** A sealed picture or file, as text so every phone reads it the same way. */
export const GET = (request: Request, context: Context) => asPerson(request, async (viewer) => {
  const store = phoneLinkStore(), id = readId((await context.params).id);
  // An employee's file has to belong to a section that is on right now.
  const area = isAdmin(viewer) ? undefined : await store.fileArea(viewer.id, id);
  const data = isAdmin(viewer) || macAreas(viewer.areas).some((one) => one === area) ? await store.file(viewer.id, id) : null;
  if (!data) return fail("That file isn’t here yet.", HTTP.notFound);
  return NextResponse.json({ data: data.toString("base64") }, { headers: NO_STORE });
}, readsMac, "Your account can't open this.");

/** With ?for= and &area= it goes into one employee's copy. */
export const PUT = (request: Request, context: Context) => asPerson(request, async (viewer) => {
  const id = readId((await context.params).id);
  if (Number(request.headers.get("content-length") ?? 0) > PHONE_LINK_LIMITS.maxFileBytes) return fail("That file is too large.", HTTP.tooLarge);
  const data = Buffer.from(await request.arrayBuffer());
  if (!data.length || data.length > PHONE_LINK_LIMITS.maxFileBytes) return fail("That file is too large.", HTTP.tooLarge);
  const store = phoneLinkStore(), query = new URL(request.url).searchParams, to = query.get("for");
  const person = to === null ? null : await staffPerson(accountStore(), to), area = to === null ? undefined : readArea(query.get("area"));
  if (to !== null && !(person && area && person.areas.includes(area))) return fail("That person doesn't have that section.", HTTP.notFound);
  const owner = person?.id ?? viewer.id;
  if (!(await store.meta(owner))) return fail("Connect a phone first.", HTTP.notFound);
  if ((await store.countFiles(owner)) >= PHONE_LINK_LIMITS.maxFiles) return fail("There are too many files.", HTTP.tooLarge);
  await store.saveFile(owner, id, data, area);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}, isAdmin, REFUSAL);
