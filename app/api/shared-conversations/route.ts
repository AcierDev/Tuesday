import { NextResponse } from "next/server";
import { SHARED_CONVERSATION_LIMITS } from "@/lib/accounts/config";
import { asAdmin, fail, HTTP, NO_STORE } from "@/lib/accounts/http";
import { viewerFromRequest } from "@/lib/accounts/session";
import { readSharedConversation, sharedConversations } from "@/lib/accounts/shared-conversations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // The Mac app only needs to know what is shared and when.
  const summary = new URL(request.url).searchParams.has("summary");
  try {
    const conversations = await (await sharedConversations())
      .find({}, { projection: summary ? { _id: 0, id: 1, sharedAt: 1 } : { _id: 0 }, sort: { sharedAt: -1 }, limit: SHARED_CONVERSATION_LIMITS.maxListed }).toArray();
    return NextResponse.json({ conversations }, { headers: NO_STORE });
  } catch {
    return fail("Could not load shared conversations.", HTTP.unavailable);
  }
}

/** Shares a conversation with the team, or updates one already shared. */
export const POST = (request: Request) => asAdmin(request, async () => {
  const raw = await request.text();
  if (raw.length > SHARED_CONVERSATION_LIMITS.maxBodyBytes) return fail("That conversation is too long to share.", HTTP.tooLarge);
  const viewer = await viewerFromRequest(request);
  const conversation = readSharedConversation(JSON.parse(raw), viewer?.kind === "account" ? viewer.name : "");
  await (await sharedConversations()).replaceOne({ id: conversation.id }, conversation, { upsert: true });
  return NextResponse.json({ ok: true, id: conversation.id }, { headers: NO_STORE });
});
