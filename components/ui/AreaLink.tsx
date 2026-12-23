"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import type { Area } from "@/lib/accounts/access-map";
import { useCan } from "@/stores/useViewerStore";

type Props = Omit<ComponentProps<typeof Link>, "href"> & { href: string; area: Area };

/** A link for accounts that can open the page, plain text for the rest. */
export function AreaLink({ area, href, children, className, title, "aria-label": label, ...rest }: Props) {
  if (useCan(area)) return <Link href={href} className={className} title={title} aria-label={label} {...rest}>{children}</Link>;
  return <span className={className} title={title} aria-label={label}>{children}</span>;
}
