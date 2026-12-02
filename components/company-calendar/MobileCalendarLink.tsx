import Link from "next/link";
import { CalendarDays } from "lucide-react";

export function MobileCalendarLink() {
  return (
    <Link href="/calendar" aria-label="Company Calendar"
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-700/70 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-sky-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-sky-400 lg:hidden">
      <CalendarDays size={14} aria-hidden="true" /> Calendar
    </Link>
  );
}
