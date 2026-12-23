"use client";

import { Fragment, useState } from "react";
import { useDndContext, useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Palette, X } from "lucide-react";
import { DayName, ScheduledOrder } from "@/typings/types";
import { OrderMeta } from "./types";
import { DraggableOrderCard } from "./DraggableOrderCard";
import { OrderCard } from "./OrderCard";
import { CapacityIndicator } from "./CapacityIndicator";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { hasPaintDesigns, paintLabelHtml } from "@/lib/planner-paint-label";
import { cn } from "@/utils/functions";

type DayColumnOrder = ScheduledOrder & { pinned: boolean };

interface DroppableDayColumnProps {
  day: DayName;
  dateLabel: string;
  orders: DayColumnOrder[];
  ordersById: Map<string, OrderMeta>;
  totalSquares: number;
  gluedSquares: number;
  capacity: number;
  greenThreshold?: number;
  onTogglePin: (itemId: string, actualDay: DayName) => void;
  date: Date;
  autoPlanEnabled: boolean;
  onToggleAutoPlan: () => void;
  // Item IDs the auto-plan run just landed in any day — used to trigger a
  // one-shot "drop in" animation on those cards.
  recentlyPlacedIds?: Set<string>;
  onContextMenu?: (e: React.MouseEvent, itemId: string) => void;
  isToday?: boolean;
  isPastDay?: boolean;
  // On mobile, only the snapped-into-view column allows vertical scrolling so
  // a horizontal swipe between days can't accidentally scroll the next day's
  // list. Always true on desktop (passed as true from the parent for md+).
  isActiveColumn?: boolean;
}

export function DroppableDayColumn({
  day,
  dateLabel,
  orders,
  ordersById,
  totalSquares,
  gluedSquares,
  capacity,
  greenThreshold,
  onTogglePin,
  date,
  autoPlanEnabled,
  onToggleAutoPlan,
  recentlyPlacedIds,
  onContextMenu,
  isToday = false,
  isPastDay = false,
  isActiveColumn = false,
}: DroppableDayColumnProps) {
  const { setNodeRef } = useDroppable({
    id: day,
    data: { day, totalSquares },
  });

  // Pinned entries always sit at the bottom of the column. Within each
  // partition the original order is preserved so manual reordering still works.
  const unpinned = orders.filter((o) => !o.pinned);
  const pinned = orders.filter((o) => o.pinned);
  const orderedIds = [...unpinned, ...pinned].map((o) => o.itemId);

  // The column's own `useDroppable.isOver` flips off whenever the cursor is
  // sitting on a card inside the column (cards register as their own
  // droppables via `useSortable`). Derive a wider "is this column the drop
  // target" from the active `over.id` instead, so the highlight and ghost
  // preview both stay on while hovering anywhere inside the column.
  const { active, over } = useDndContext();
  const overId = over?.id != null ? String(over.id) : null;
  const isTargetingThisColumn =
    !!overId &&
    (overId === day || orders.some((o) => o.itemId === overId));

  const activeId = active?.id != null ? String(active.id) : undefined;
  const activeMeta = activeId ? ordersById.get(activeId) : undefined;
  const activeAlreadyHere = activeId
    ? orders.some((o) => o.itemId === activeId)
    : false;
  const showGhost =
    isTargetingThisColumn && !!activeMeta && !activeAlreadyHere;

  // Drop position follows the cursor. When over an unpinned card, the ghost
  // slots before (cursor on top half) or after (cursor on bottom half) — so
  // the user can land on either side of any card, including the very last
  // one. Hovering over a pinned card slots the ghost at the top of unpinned;
  // column body / empty area falls through to the bottom. handleDragEnd uses
  // the same rule.
  const dropsAfterOver = (() => {
    const activeRect = active?.rect.current.translated;
    const overRect = over?.rect;
    if (!activeRect || !overRect) return false;
    return (
      activeRect.top + activeRect.height / 2 >
      overRect.top + overRect.height / 2
    );
  })();
  const ghostIdx = (() => {
    if (!showGhost) return -1;
    if (overId && overId !== day) {
      const unpinnedIdx = unpinned.findIndex((o) => o.itemId === overId);
      if (unpinnedIdx !== -1) return unpinnedIdx + (dropsAfterOver ? 1 : 0);
      if (pinned.some((o) => o.itemId === overId)) return 0;
    }
    return unpinned.length;
  })();

  // Paint flow is two-step: first click on the Paint button enters selection
  // mode and pre-checks every order; user can deselect any they want excluded;
  // second click prints the label using only the still-checked orders.
  const [paintSelectionMode, setPaintSelectionMode] = useState(false);
  const [selectedForPaint, setSelectedForPaint] = useState<Set<string>>(
    new Set()
  );

  const paintOrders = paintSelectionMode
    ? orders.filter((o) => selectedForPaint.has(o.itemId))
    : orders;

  const togglePaintSelection = (itemId: string) => {
    setSelectedForPaint((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const enterPaintSelection = () => {
    setSelectedForPaint(new Set(orders.map((o) => o.itemId)));
    setPaintSelectionMode(true);
  };

  const exitPaintSelection = () => {
    setPaintSelectionMode(false);
    setSelectedForPaint(new Set());
  };

  const paintMetas = paintOrders.flatMap((order) => ordersById.get(order.itemId) ?? []);

  // 4x6 portrait paint label. Renders the self-contained doc into a hidden
  // iframe attached to this page and prints from there — no new window/tab,
  // so popup blockers don't apply.
  const PRINT_DELAY_MS = 250;
  const PRINT_CLEANUP_MS = 1000;
  const printPaintLabel = () => {
    const html = paintLabelHtml({ day, dateLabel, orders: paintMetas });
    if (!html) return;

    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, PRINT_CLEANUP_MS);
    }, PRINT_DELAY_MS);
  };

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex flex-col h-full min-h-0 rounded-xl border transition-colors",
        isToday
          ? "bg-blue-500/10 dark:bg-blue-500/15 border-blue-400/50 dark:border-blue-500/40 shadow-sm shadow-blue-500/10"
          : "bg-gray-50/50 dark:bg-gray-900/50 border-transparent hover:border-gray-200 dark:hover:border-gray-800",
        isTargetingThisColumn && "border-primary/50 bg-primary/5 ring-2 ring-primary/20"
      )}
    >
      {/* Header */}
      <div
        className={cn(
          "p-3 pb-2 border-b backdrop-blur-sm rounded-t-xl sticky top-0 z-10 transition-opacity duration-200",
          isToday
            ? "border-blue-400/50 dark:border-blue-500/40 bg-blue-500/10 dark:bg-blue-500/15"
            : "border-gray-100 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50",
          !autoPlanEnabled && "opacity-50"
        )}
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-baseline gap-1.5">
            <h3
              className={cn(
                "text-[21px] font-semibold",
                isToday
                  ? "text-blue-700 dark:text-blue-200"
                  : "text-gray-900 dark:text-gray-100"
              )}
            >
              {day}
            </h3>
            <span
              className={cn(
                "text-[15.6px] font-semibold",
                isToday
                  ? "text-blue-700/90 dark:text-blue-300"
                  : "text-gray-500 font-medium"
              )}
            >
              {dateLabel}
            </span>
          </div>
          <Checkbox
            checked={autoPlanEnabled}
            onCheckedChange={() => onToggleAutoPlan()}
            aria-label={`Include ${day} in auto-plan`}
            className="cursor-pointer h-3.5 w-3.5 border-gray-200 dark:border-gray-800 opacity-30 hover:opacity-70 transition-opacity data-[state=checked]:bg-gray-300/70 data-[state=checked]:border-gray-300/70 dark:data-[state=checked]:bg-gray-700/70 dark:data-[state=checked]:border-gray-700/70 data-[state=checked]:text-white/70 [&_svg]:h-2.5 [&_svg]:w-2.5"
          />
        </div>
        <CapacityIndicator
          current={totalSquares}
          max={capacity}
          greenThreshold={greenThreshold}
          glued={gluedSquares}
          gluedOnly={isPastDay}
          isCurrentDay={isToday}
        />
      </div>

      {/* List — fills the column body and scrolls independently per day so
          horizontal day-swiping doesn't drag a neighboring day's list. On
          mobile the inactive (mid-swipe) column locks vertical scroll so
          touching the next day during the swipe can't scroll it; desktop
          always allows scroll. */}
      <div
        className={cn(
          "p-2 flex-1 min-h-0 transition-opacity duration-200",
          isActiveColumn
            ? "overflow-y-auto"
            : "overflow-y-hidden md:overflow-y-auto",
          !autoPlanEnabled && "opacity-50"
        )}
      >
        <SortableContext items={orderedIds} strategy={verticalListSortingStrategy}>
          {orders.length === 0 ? (
            showGhost && activeMeta ? (
              <div className="opacity-40 pointer-events-none mb-2.5">
                <OrderCard
                  meta={activeMeta}
                  isScheduled
                  scheduledDay={day}
                  referenceDate={date}
                />
              </div>
            ) : (
              <div
                className={cn(
                  "h-[120px] border-2 border-dashed rounded-lg m-1 transition-colors",
                  isTargetingThisColumn
                    ? "border-primary/60 bg-primary/5"
                    : "border-gray-200 dark:border-gray-800"
                )}
              />
            )
          ) : (
            <div className="space-y-2">
              {pinned.length > 0 && (
                <div
                  className={cn(
                    unpinned.length > 0 &&
                      "pb-3 mb-3 border-b-2 border-dashed border-amber-300/60 dark:border-amber-700/40"
                  )}
                >
                  <div className="text-[0.625rem] uppercase tracking-wider font-semibold text-amber-600 dark:text-amber-400 px-1 pb-2 flex items-center gap-1">
                    <span className="inline-block w-1 h-1 rounded-full bg-amber-500" />
                    Pinned
                  </div>
                  <div className="space-y-2 cursor-pin">
                    {pinned.map((order) => {
                      const meta = ordersById.get(order.itemId);
                      if (!meta) return null;
                      return (
                        <DraggableOrderCard
                          key={order.itemId}
                          id={order.itemId}
                          meta={meta}
                          isScheduled
                          scheduledDay={day}
                          onTogglePin={() =>
                            onTogglePin(order.itemId, order.day)
                          }
                          isPinned
                          referenceDate={date}
                          onContextMenu={
                            onContextMenu
                              ? (e) => onContextMenu(e, order.itemId)
                              : undefined
                          }
                          selectionMode={paintSelectionMode}
                          isSelected={selectedForPaint.has(order.itemId)}
                          onToggleSelection={() =>
                            togglePaintSelection(order.itemId)
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              )}
              {unpinned.map((order, idx) => {
                const meta = ordersById.get(order.itemId);
                if (!meta) return null;
                return (
                  <Fragment key={order.itemId}>
                    {showGhost && idx === ghostIdx && activeMeta && (
                      <div className="opacity-40 pointer-events-none">
                        <OrderCard
                          meta={activeMeta}
                          isScheduled
                          scheduledDay={day}
                          referenceDate={date}
                        />
                      </div>
                    )}
                    <DraggableOrderCard
                      id={order.itemId}
                      meta={meta}
                      isScheduled
                      scheduledDay={day}
                      onTogglePin={() => onTogglePin(order.itemId, order.day)}
                      isPinned={false}
                      referenceDate={date}
                      justPlaced={recentlyPlacedIds?.has(order.itemId) ?? false}
                      placeIndex={idx}
                      onContextMenu={
                        onContextMenu
                          ? (e) => onContextMenu(e, order.itemId)
                          : undefined
                      }
                      selectionMode={paintSelectionMode}
                      isSelected={selectedForPaint.has(order.itemId)}
                      onToggleSelection={() =>
                        togglePaintSelection(order.itemId)
                      }
                    />
                  </Fragment>
                );
              })}
              {showGhost && ghostIdx === unpinned.length && activeMeta && (
                <div className="opacity-40 pointer-events-none">
                  <OrderCard
                    meta={activeMeta}
                    isScheduled
                    scheduledDay={day}
                    referenceDate={date}
                  />
                </div>
              )}
            </div>
          )}
        </SortableContext>
      </div>

      {/* Paint button: first click puts the column into selection mode (every
          order is pre-checked); second click prints the 4×6 paint label using
          only the still-checked orders. Cancel exits without printing. */}
      <div className="flex items-center justify-center gap-2 px-3 py-2 rounded-b-xl">
        {paintSelectionMode ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={exitPaintSelection}
              className="h-7 px-2 text-xs font-semibold text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <X className="mr-1 h-3.5 w-3.5" />
              Cancel
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={!hasPaintDesigns(paintMetas)}
              onClick={() => {
                printPaintLabel();
                exitPaintSelection();
              }}
              className="h-7 px-3 text-xs font-semibold"
            >
              <Palette className="mr-1.5 h-3.5 w-3.5" />
              Print ({selectedForPaint.size})
            </Button>
          </>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            disabled={orders.length === 0}
            onClick={enterPaintSelection}
            className="h-7 px-3 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100"
          >
            <Palette className="mr-1.5 h-3.5 w-3.5" />
            Paint
          </Button>
        )}
      </div>
    </div>
  );
}
