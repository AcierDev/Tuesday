import { NextResponse } from "next/server";
import { asAdmin, NO_STORE } from "@/lib/accounts/http";
import { sharedConversations } from "@/lib/accounts/shared-conversations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Stops sharing. The original conversation is untouched. */
export const DELETE = (request: Request, { params }: { params: Promise<{ id: string }> }) => asAdmin(request, async () => {
  await (await sharedConversations()).deleteOne({ id: (await params).id });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
});
