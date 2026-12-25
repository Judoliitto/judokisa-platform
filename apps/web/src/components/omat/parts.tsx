// What Omat's groups share (design-system.md §5.3, "Omat's groups").
import type { ReactNode } from "react";
import { ChevronRight, Link } from "@judokisa/ui";

export const SECTION_HEADING =
  "border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic";

/** A list row leading to a page: its name, a line under it, and what stands before and after. */
export function OmatRow({
  href,
  title,
  description,
  lead,
  trail,
}: {
  href: string;
  title: string;
  description: string;
  lead?: ReactNode;
  trail?: ReactNode;
}) {
  return (
    <Link variant="row" href={href}>
      <span className="flex min-w-0 items-center gap-3">
        {lead}
        <span className="min-w-0">
          <span className="block">{title}</span>
          <span className="block text-meta font-regular text-muted">{description}</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {trail}
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
      </span>
    </Link>
  );
}
