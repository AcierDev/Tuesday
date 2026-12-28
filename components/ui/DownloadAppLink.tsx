"use client";

import { useEffect, useState } from "react";
import { DOWNLOAD_PATH, isDesktopApp } from "@/lib/app-downloads";

/** Link to the app downloads. Hidden inside the desktop app itself. */
export function DownloadAppLink({ className, children }: { className?: string; children: React.ReactNode }) {
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(isDesktopApp(navigator.userAgent)), []);
  if (inApp) return null;
  // A full page load: the download page has no navigation or order data.
  return <a href={DOWNLOAD_PATH} className={className}>{children}</a>;
}
