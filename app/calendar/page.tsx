import type { Metadata } from "next";
import { CompanyCalendar } from "@/components/company-calendar/CompanyCalendar";

export const metadata: Metadata = {
  title: "Company Calendar | Dashboard",
  description: "Everwood's holiday closures and work cutoffs in Henderson, Nevada.",
};

export const dynamic = "force-dynamic";

export default function CompanyCalendarPage() {
  return <CompanyCalendar initialNow={Date.now()} />;
}
