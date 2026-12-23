"use client";

import { useEffect, useState } from "react";
import { NO_ACCESS_PATH } from "@/lib/app-boot";
import { useViewerStore } from "@/stores/useViewerStore";

export default function NoAccessPage() {
  const signOut = useViewerStore((state) => state.signOut);
  const [home, setHome] = useState<string | null>(null);
  useEffect(() => {
    void fetch("/api/me", { cache: "no-store" }).then((response) => response.json())
      .then((result: { home?: string }) => setHome(result.home && result.home !== NO_ACCESS_PATH ? result.home : null))
      .catch(() => undefined);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-950 px-4 text-gray-100">
      <div className="w-full max-w-sm rounded-2xl border border-gray-700 bg-gray-900 p-8 text-center shadow-xl">
        <h1 className="text-xl font-semibold">This page isn&apos;t part of your account</h1>
        <p className="mt-2 text-sm text-gray-400">Ask an admin if you need it.</p>
        <div className="mt-6 flex justify-center gap-3">
          {/* A full page load, so the app starts fresh with this account's pages. */}
          {home && <a href={home} className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-gray-950">Go back</a>}
          <button type="button" onClick={() => void signOut()} className="rounded-lg border border-gray-600 px-4 py-2 text-sm">Sign out</button>
        </div>
      </div>
    </div>
  );
}
