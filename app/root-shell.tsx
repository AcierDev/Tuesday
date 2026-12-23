"use client";

import { usePathname } from "next/navigation";

import { isBarePath } from "@/lib/app-boot";
import { AppShell } from "./app-shell";

// The password and no-access pages render bare; the stores skip their data boot there
// (see lib/app-boot.ts).
export function RootShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (isBarePath(pathname)) return <>{children}</>;
  return <AppShell>{children}</AppShell>;
}
