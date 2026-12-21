"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { FileWarning } from "lucide-react";
import { parseISO, isValid } from "date-fns";
import { cn } from "@/utils/functions";
import React from "react";
import { Item, ColumnTitles, ItemStatus } from "@/typings/types";
import { useOrderStore } from "@/stores/useOrderStore";
import { DueBadge } from "./DueBadge";
import {
  useTodayScheduledIds,
  useTomorrowScheduledIds,
} from "@/hooks/useTodayScheduledIds";
import { OrderNameDisplay } from "@/components/orders/name-tokens";
import { ORDER_ROW_LAYOUT } from "@/config/order-attention-layout";
import { OrderWipBadge } from "@/components/orders/OrderWipBadge";
import { EtsyImportReviewBadge } from "@/components/orders/EtsyImportReviewBadge";
import { isOrderTouchUpKit, OrderTouchUpKitBadge } from "@/components/orders/OrderTouchUpKitBadge";
import { destinationStateCode, OrderDestinationState } from "@/components/orders/OrderDestinationState";
import { needsEtsyImportReview } from "@/lib/etsy/import-review";
import { isOrderWip } from "@/lib/order-wip";
import { useIsTouchDevice } from "@/hooks/useIsTouchDevice";
import { showErrorToast } from "@/components/ui/app-toast";

// // Add this style block right after imports
// const pulseKeyframes = `
//   @keyframes pulse {
//     0% {
//       transform: scale(1);
//     }
//     50% {
//       transform: scale(1.5);
//     }
//     100% {
//       transform: scale(1);
//     }
//   }
// `;

// // Add the style element to inject the keyframes
// const styleElement = document.createElement("style");
// styleElement.textContent = pulseKeyframes;
// if (typeof document !== "undefined") {
//   document.head.appendChild(styleElement);
// }

// Phones trim the name's right padding (nameSpacing uses pr-2) to give the
// narrow name column a few more pixels.
const PHONE_NAME_RIGHT_PADDING = "pr-1 sm:pr-2";

interface NameCellProps {
  item: Item;
  columnValue: {
    text: string;
    columnName: string;
  };
  tags?: {
    isDuplicate: boolean;
    isVertical: boolean;
    hasCustomerMessage: boolean;
  };
}

export const NameCell: React.FC<NameCellProps> = ({
  item,
  columnValue,
  tags,
}) => {
  const stateCode = destinationStateCode(item.shippingDetails?.state);
  const touchUpKit = isOrderTouchUpKit(item);
  const [inputValue, setInputValue] = useState(columnValue.text || "");
  const [isEditing, setIsEditing] = useState(false);
  const previousValueRef = useRef(columnValue.text);

  const updateItem = useOrderStore((state) => state.updateItem);

  useEffect(() => {
    if (columnValue.text !== previousValueRef.current) {
      setInputValue(columnValue.text || "");
      previousValueRef.current = columnValue.text;
    }
  }, [columnValue.text]);

  const handleUpdate = useCallback(async () => {
    if (inputValue === columnValue.text) return;

    try {
      const updatedItem = {
        ...item,
        customerName: inputValue,
        // We can rely on the store to handle metadata like timestamps if needed,
        // or pass a separate metadata object if we really need to track lastModified per field.
        // For now, simple update.
      };
      await updateItem(updatedItem, ColumnTitles.Customer_Name);
    } catch (err) {
      console.error("Failed to update ColumnValue", err);
      setInputValue(columnValue.text || "");
      showErrorToast("Couldn't save the name. Try again.");
    }
  }, [inputValue, columnValue.text, item, updateItem]);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newValue = e.target.value;
      setInputValue(newValue);
    },
    []
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      // Keep keys dnd-kit's KeyboardSensor uses (Space, Enter, arrows) from
      // bubbling to the draggable row and triggering a drag activation.
      if (
        e.key === " " ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown"
      ) {
        e.stopPropagation();
      }
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        setIsEditing(false);
        handleUpdate();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setInputValue(columnValue.text || "");
        setIsEditing(false);
      }
    },
    [columnValue.text, handleUpdate]
  );

  const handleBlur = useCallback(async () => {
    setIsEditing(false);
    await handleUpdate();
  }, [handleUpdate]);

  const handleFocus = useCallback(() => {
    setIsEditing(true);
  }, []);

  // On touch screens a tap shouldn't pop the keyboard while scrolling or
  // swiping rows; names are edited via the row's ⋮ → Edit instead.
  const isTouch = useIsTouchDevice();

  const isToday = useTodayScheduledIds().has(item.id);
  const isTomorrowRaw = useTomorrowScheduledIds().has(item.id);
  const isTomorrow = !isToday && isTomorrowRaw;
  const scheduleTag = isToday
    ? { label: "Today", classes: "bg-amber-500/80 hover:bg-amber-500/90" }
    : isTomorrow
    ? { label: "Tomorrow", classes: "bg-sky-500/70 hover:bg-sky-500/80" }
    : null;
  const parsedDueDate = item.dueDate ? parseISO(item.dueDate) : null;

  const dueBadge =
    parsedDueDate &&
    isValid(parsedDueDate) &&
    item.status !== ItemStatus.Done ? (
      <DueBadge item={item} />
    ) : null;

  const scheduleBadge = scheduleTag ? (
    <span
      aria-label={`Planned for ${scheduleTag.label.toLowerCase()}`}
      className={cn(
        "inline-flex items-center justify-center h-[0.89375rem] px-1.5 rounded-sm whitespace-nowrap flex-shrink-0",
        "text-white text-[0.5rem] leading-none font-bold uppercase tracking-wider",
        "shadow-[inset_0_1px_0_rgba(255,255,255,0.2),inset_0_-1px_0_rgba(0,0,0,0.04),0_1px_2px_rgba(0,0,0,0.06)]",
        "[text-shadow:_0_1px_2px_rgb(0_0_0_/_28%)]",
        scheduleTag.classes
      )}
    >
      {scheduleTag.label}
    </span>
  ) : null;

  // The cell is shifted 13px left into the shipping column; on phones it also
  // widens by the same 13px (plus tighter gaps) so the name gets that room.
  return (
    <div className={cn(
      "flex items-center w-[calc(100%+13px)] sm:w-full h-full relative group -translate-x-[13px]",
      touchUpKit && !isEditing && "max-sm:flex-col max-sm:items-start max-sm:justify-center max-sm:pb-1"
    )}>
      <div className="flex min-w-0 items-center gap-1 sm:gap-2 w-full">
        <div className="flex w-[1.875rem] shrink-0 items-center justify-center sm:w-[2.475rem]">
          {dueBadge}
        </div>
        {isEditing ? (
          <div className="flex flex-1 min-w-0 items-center justify-start gap-2">
            <div className="flex flex-col items-start gap-0.5 flex-1 min-w-0">
              {scheduleBadge}
              <input
                type="text"
                value={inputValue}
                onChange={handleInputChange}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                className={cn(
                  "w-full focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
                  ORDER_ROW_LAYOUT.nameSpacing,
                  "font-medium text-left break-words",
                  "transition-shadow duration-200",
                  "rounded-md",
                  "bg-background border border-input"
                )}
                autoFocus
              />
            </div>
          </div>
        ) : (
          <div
            className={cn(
              "min-w-0 flex-1 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
              ORDER_ROW_LAYOUT.nameSpacing,
              PHONE_NAME_RIGHT_PADDING,
              "font-medium text-left break-words",
              "rounded-md",
              "flex items-center justify-start gap-2"
            )}
            onClick={isTouch ? undefined : handleFocus}
          >
            <OrderNameDisplay rawName={inputValue} order={item} compact extraBadge={
              touchUpKit || stateCode || scheduleBadge || isOrderWip(item) || needsEtsyImportReview(item)
                ? <>
                    {touchUpKit && <span className="hidden sm:inline-flex"><OrderTouchUpKitBadge notes={item.notes} /></span>}
                    <OrderDestinationState code={stateCode} />
                    {scheduleBadge}
                    <OrderWipBadge item={item} />
                    <EtsyImportReviewBadge item={item} />
                  </>
                : null
            } />
          </div>
        )}
        {tags?.isDuplicate && (
          <Tooltip>
            <TooltipTrigger className="shrink-0">
              <FileWarning className="h-4 w-4 text-orange-500" />
            </TooltipTrigger>
            <TooltipContent>
              <p>Multiple orders with this customer name</p>
            </TooltipContent>
          </Tooltip>
        )}
      </div>
      {touchUpKit && !isEditing && (
        <div className="pl-1 sm:hidden"><OrderTouchUpKitBadge notes={item.notes} compact /></div>
      )}
    </div>
  );
};
