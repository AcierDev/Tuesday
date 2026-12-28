"use client";

import { useEffect, useState } from "react";
import { Truck } from "lucide-react";

import { FEDEX_PICKUP_POLL_MS } from "@/config/fedex-pickup";
import { afterBoardBoot } from "@/lib/deferred-boot";
import type { PickupState, PickupStatus } from "@/lib/fedex-pickup";
import { cn } from "@/utils/functions";

const TONE: Record<PickupState, string> = {
  scheduled: "text-emerald-300 ring-emerald-400/40",
  none: "text-gray-300 ring-white/15",
  unconfirmed: "text-amber-300 ring-amber-400/40",
};

const UNREACHABLE: Pick<PickupStatus, "state" | "label" | "detail"> = {
  state: "unconfirmed",
  label: "FedEx pickup not confirmed",
  detail: "Couldn’t check just now. It will try again.",
};

/** The small tag in the corner of every signed-in page: is FedEx coming today? */
export function FedExPickupTag({ sidebarOpen }: { sidebarOpen: boolean }) {
  const [status, setStatus] = useState<Pick<PickupStatus, "state" | "label" | "detail"> | null>(null);

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch("/api/shipping/fedex-pickup-status", { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const next = (await response.json()) as PickupStatus;
        if (!stopped) setStatus(next);
      } catch {
        // An old answer could be wrong by now, so don't keep showing it.
        if (!stopped) setStatus(UNREACHABLE);
      }
    };
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    let timer: ReturnType<typeof setInterval> | undefined;
    const cancelBoot = afterBoardBoot(() => {
      void load();
      timer = setInterval(onVisible, FEDEX_PICKUP_POLL_MS);
      document.addEventListener("visibilitychange", onVisible);
    });
    return () => {
      stopped = true;
      cancelBoot();
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!status) return null;
  return (
    <div
      role="status"
      title={status.detail}
      data-pickup={status.state}
      className={cn(
        "fixed left-3 z-40 flex items-center gap-1.5 rounded-full bg-gray-950/85 px-2.5 py-1 text-[11px] font-medium leading-none shadow-lg shadow-black/30 ring-1 backdrop-blur-md transition-[left] duration-300 print:hidden",
        "bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-3",
        sidebarOpen ? "lg:left-[16.75rem]" : "lg:left-20",
        TONE[status.state]
      )}
    >
      <Truck className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden />
      {status.label}
    </div>
  );
}
