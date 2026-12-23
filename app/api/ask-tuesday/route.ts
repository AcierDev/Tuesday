import { handleAskTuesday } from "@/lib/ask-tuesday/http";
import { authorizeRequest } from "@/lib/accounts/session";
import { readTuesdaySnapshot } from "@/lib/ask-tuesday/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (request: Request) => handleAskTuesday(request, {
  authorize: authorizeRequest,
  load: readTuesdaySnapshot,
  now: () => new Date().toISOString(),
});
