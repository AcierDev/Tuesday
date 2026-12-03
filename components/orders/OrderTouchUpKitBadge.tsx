import React from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Item } from "@/typings/types";
import { cn } from "@/utils/functions";

const explicitNameMarker = /\btouch[\t \p{Pd}]*up[\t ]+(?:kits?|paint)\b/iu;
const legacyNameSuffix = /\btouch[\t \p{Pd}]*ups?[\t ]*(?:\([^()]+\))?[\t ]*$/iu;
const legacyNumberedSuffix = /\btouch[\t \p{Pd}]*ups?[\t ]+(?:of[\t ]+)?#\d+(?:[\t ]+#\d+)*[\t ]*\)?$/iu;
const oneSquare = /^1\s*[×x]\s*1$/i;
const notesMarker = /^[\t ]*touch[\t \p{Pd}]*up[\t ]+(?:kit|paint)\b[\t ]*(?=$|[:(\p{Pd}])/imu;
const etsyThreadUrl = /(?:^|[\s(<\[])(https:\/\/www\.etsy\.com\/messages\/\d+)(?=$|\s|[)>\].,;!?]+(?=\s|$))/;
const badgeClasses = "inline-flex h-4 shrink-0 items-center whitespace-nowrap rounded-sm bg-emerald-200 px-1.5 text-[0.625rem] font-bold leading-none text-emerald-950 ring-1 ring-inset ring-emerald-500/40 dark:bg-emerald-300";

export function isOrderTouchUpKit({ customerName = "", notes = "", size = "" }: Pick<Item, "customerName" | "notes" | "size">): boolean {
  if (explicitNameMarker.test(customerName) || notesMarker.test(notes)) return true;
  if (/\bhardware\b/i.test(customerName)) return false;
  // Older kit records without an explicit kit or paint label use a short
  // suffix, or a list of paint numbers on 1x1 orders.
  return legacyNameSuffix.test(customerName) || (oneSquare.test(size) && legacyNumberedSuffix.test(customerName));
}

function stopRowInteraction(event: React.SyntheticEvent) {
  event.stopPropagation();
}

function EtsyHelpThreadLink({ href, inDetails = false, className }: { href: string; inDetails?: boolean; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className={cn("whitespace-nowrap font-semibold text-sky-700 underline underline-offset-2 hover:text-sky-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-300 dark:hover:text-sky-100",
        inDetails ? "mt-3 inline-block text-sm" : "text-[0.625rem]", className)}
      onClick={stopRowInteraction} onPointerDown={stopRowInteraction} onKeyDown={stopRowInteraction}>Etsy help thread</a>
  );
}

export function OrderTouchUpKitBadge({ notes, compact = false }: { notes?: string; compact?: boolean }) {
  const thread = notes?.match(etsyThreadUrl)?.[1];
  const details = notes?.split(/\r?\n/).filter((line) => {
    const text = line.trim();
    return !thread || (text !== thread && !/^Etsy help thread:?$/i.test(text));
  }).join("\n").trim();

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      {details ? (
        <Popover>
          <PopoverTrigger type="button" data-touch-up-kit="true" aria-label="Touch-up kit details"
            className={cn(badgeClasses, "cursor-pointer gap-0.5 hover:bg-emerald-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500")}
            onClick={stopRowInteraction} onPointerDown={stopRowInteraction} onKeyDown={stopRowInteraction}>
            Touch-up kit<ChevronDown aria-hidden="true" className={cn("size-2.5", compact && "max-sm:hidden")} />
          </PopoverTrigger>
          <PopoverContent align="start" aria-label="Touch-up kit details"
            className="max-h-[70vh] w-[22rem] max-w-[calc(100vw-2rem)] overflow-y-auto p-3"
            onClick={stopRowInteraction} onPointerDown={stopRowInteraction}>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{details}</p>
            {thread && <EtsyHelpThreadLink href={thread} inDetails />}
          </PopoverContent>
        </Popover>
      ) : (
        <span data-touch-up-kit="true" className={badgeClasses}>Touch-up kit</span>
      )}
      {thread && <EtsyHelpThreadLink href={thread} className={compact && details ? "max-sm:hidden" : undefined} />}
    </span>
  );
}
