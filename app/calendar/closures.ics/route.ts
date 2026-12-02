import { holidayClosuresIcs } from "@/lib/company-calendar";

export function GET() {
  return new Response(holidayClosuresIcs(), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="everwood-holiday-closures.ics"',
    },
  });
}
