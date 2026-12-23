import { companyCalendar } from "@/lib/company-calendar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The published closures, for the Mac app's calendar. */
export function GET() {
  const { start, end, closures, limitedDays } = companyCalendar;
  return Response.json({ start, end, closures, limitedDays }, { headers: { "Cache-Control": "private, no-store" } });
}
