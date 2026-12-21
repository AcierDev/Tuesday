"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import React, { useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsTouchDevice } from "@/hooks/useIsTouchDevice";
import type { Item } from "@/typings/types";
import { cn } from "@/utils/functions";

type PreviewProps = {
  text: string;
  order: Pick<Item, "design" | "size" | "notes">;
  className?: string;
  children: React.ReactNode;
};

function stopRowInteraction(event: React.SyntheticEvent) {
  event.stopPropagation();
}

// React events from either portal still bubble through the editable, draggable row.
const panelProps = {
  "data-order-text-preview": "",
  className: cn(
    "z-50 w-96 max-w-[var(--radix-popper-available-width)] max-h-[min(65dvh,var(--radix-popper-available-height))]",
    "overflow-y-auto overscroll-contain select-text [overflow-wrap:anywhere]",
    "rounded-xl border bg-popover p-4 text-left text-sm font-normal leading-relaxed text-popover-foreground shadow-xl"
  ),
  collisionPadding: 12,
  sideOffset: 6,
  hideWhenDetached: true,
  onClick: stopRowInteraction,
  onPointerDown: stopRowInteraction,
  onMouseDown: stopRowInteraction,
  onTouchStart: stopRowInteraction,
  onKeyDown: stopRowInteraction,
};

export function OrderTextPreview({ text, order, className, children }: PreviewProps) {
  const touch = useIsTouchDevice();
  const panel = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<"right" | "bottom">("right");
  const details = [order.design, order.size].filter(Boolean).join(" · ");
  const notes = order.notes?.trim();
  const triggerClass = cn("rounded-sm text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500", className);
  const body = (
    <>
      {details && <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{details}</p>}
      <p className="whitespace-pre-wrap text-[15px] font-medium">{text}</p>
      {notes && (
        <div className="mt-3 border-t pt-2.5">
          <p className="mb-1 text-xs font-semibold text-muted-foreground">Notes</p>
          <p className="whitespace-pre-wrap">{notes}</p>
        </div>
      )}
    </>
  );

  if (touch) {
    return (
      <Popover>
        <PopoverTrigger type="button" className={triggerClass} onClick={stopRowInteraction} onKeyDown={stopRowInteraction}>
          {children}
        </PopoverTrigger>
        <PopoverContent {...panelProps} aria-label="Full order text" align="start">
          {body}
        </PopoverContent>
      </Popover>
    );
  }

  function scrollPreview(event: React.KeyboardEvent) {
    const target = panel.current;
    if (!target) return;
    const page = target.clientHeight * 0.8;
    const offsets: Record<string, number> = { ArrowDown: 40, ArrowUp: -40, PageDown: page, PageUp: -page };
    const offset = offsets[event.key];
    if (!offset || target.scrollHeight <= target.clientHeight) return;
    event.preventDefault();
    event.stopPropagation();
    target.scrollBy(0, offset);
  }

  return (
    <Tooltip.Root delayDuration={260} onOpenChange={(open) => {
      // Keep adjacent rows readable on wide boards. Narrow windows need the full width.
      if (open) setSide(window.innerWidth < 960 ? "bottom" : "right");
    }}>
      <Tooltip.Trigger asChild onPointerMove={(event) => { if (event.buttons) event.preventDefault(); }}>
        <span tabIndex={0} className={triggerClass} onKeyDown={scrollPreview}>{children}</span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content {...panelProps} ref={panel} side={side} aria-label={[details, text, notes].filter(Boolean).join("\n")}>
          {body}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
