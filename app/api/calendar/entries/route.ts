import { getDb } from "@/app/api/db/connect";
import { createCalendarEntryHandlers, createCalendarEntryStore } from "@/lib/company-calendar-entries-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = createCalendarEntryHandlers(async () => createCalendarEntryStore(await getDb()));

export const GET = handlers.GET;
export const POST = handlers.POST;
export const PATCH = handlers.PATCH;
