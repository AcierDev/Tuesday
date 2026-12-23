import { NextResponse } from "next/server";
import { format } from "date-fns";
import { getDb } from "@/app/api/db/connect";
import { calculateSquares } from "@/components/production-planning/planner-data";
import { parseDueDay } from "@/components/production-planning/planner-dates";
import { paintLabelHtml } from "@/lib/planner-paint-label";
import type { Item } from "@/typings/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HTTP_BAD_REQUEST = 400;
const HTTP_SERVER_ERROR = 500;
const MAX_ORDERS = 200;

// Body: { date: "YYYY-MM-DD", ids: order ids }. Returns the label as a page to print.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { date?: unknown; ids?: unknown } | null;
  const date = typeof body?.date === "string" ? parseDueDay(body.date) : null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string").slice(0, MAX_ORDERS) : [];
  if (!date || !ids.length) return NextResponse.json({ error: "Pick a day and at least one order." }, { status: HTTP_BAD_REQUEST });
  try {
    const items = await (await getDb()).collection<Item>(`items-${process.env.NEXT_PUBLIC_MODE}`)
      .find({ id: { $in: ids } }, { projection: { _id: 0, id: 1, design: 1, size: 1 } }).toArray();
    const html = paintLabelHtml({ day: format(date, "EEEE"), dateLabel: format(date, "MMM d"), orders: items.map((item) => ({ item, squares: calculateSquares(item) })) });
    if (!html) return NextResponse.json({ error: "These orders have no design to paint." }, { status: HTTP_BAD_REQUEST });
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Paint label failed", error);
    return NextResponse.json({ error: "The paint label could not be made." }, { status: HTTP_SERVER_ERROR });
  }
}
