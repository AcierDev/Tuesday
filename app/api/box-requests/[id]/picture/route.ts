import { NextResponse } from "next/server";
import { canOpen } from "@/lib/accounts/access-map";
import { asAdmin, asPerson, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { BOX_REQUEST_LIMITS, pictureType, readReportTime } from "@/lib/box-requests/requests";
import { boxRequestStore } from "@/lib/box-requests/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HTTP_CONFLICT = 409, HTTP_WRONG_TYPE = 415, TOO_LARGE = "That picture is too large.";
type Context = { params: Promise<{ id: string }> };

// The middleware skips this path, so each call checks the sign-in here.

/** The plan the Box Making chat drew. */
export const GET = (request: Request, { params }: Context) => asPerson(request, async () => {
  const picture = await boxRequestStore().picture((await params).id);
  if (!picture) return fail("There is no picture.", HTTP.notFound);
  return new NextResponse(new Uint8Array(picture.data), { headers: { ...NO_STORE, "Content-Type": picture.type, "X-Content-Type-Options": "nosniff" } });
}, (viewer) => canOpen(viewer, "/api/box-requests", "GET"), "Your account can't open this.");

/** Belongs to the result that was reported with the same ?at=. */
export const PUT = (request: Request, { params }: Context) => asAdmin(request, async () => {
  const { id } = await params, at = readReportTime(new URL(request.url).searchParams.get("at"));
  if (Number(request.headers.get("content-length") ?? 0) > BOX_REQUEST_LIMITS.maxPictureBytes) return fail(TOO_LARGE, HTTP.tooLarge);
  const data = Buffer.from(await request.arrayBuffer());
  if (data.length > BOX_REQUEST_LIMITS.maxPictureBytes) return fail(TOO_LARGE, HTTP.tooLarge);
  const type = pictureType(data);
  if (!type) return fail("Send a PNG or JPEG picture.", HTTP_WRONG_TYPE);
  const store = boxRequestStore();
  if (await store.savePicture(id, { at, type, data })) return NextResponse.json({ ok: true }, { headers: NO_STORE });
  return (await store.get(id)) ? fail("There is a newer result.", HTTP_CONFLICT) : fail("That request wasn’t found.", HTTP.notFound);
});
