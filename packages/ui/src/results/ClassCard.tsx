import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cx } from "../classes.ts";
import { Link } from "../Link.tsx";

export interface ClassCardProps {
  /** E.g. "P15 −50 kg". */
  title: string;
  /** The class's page. */
  href: string;
  /** E.g. "7 kilpailijaa". */
  details: string;
  /** Before the details, why there are no placements, e.g. "Kesken". */
  status?: string | undefined;
  /** By where the card is. */
  headingLevel: 2 | 3;
  /** The placements (PlacementList). Without them the card is only its heading. */
  children?: ReactNode;
}

/** A class of a competition's results: its heading is one link to the class. */
export function ClassCard({
  title,
  href,
  details,
  status,
  headingLevel,
  children,
}: ClassCardProps) {
  const Heading = `h${String(headingLevel)}` as "h2" | "h3";
  return (
    <article
      className={cx(
        "flex min-w-0 flex-col overflow-hidden rounded-sm border border-line bg-bg shadow-card",
        children !== undefined && "h-full",
      )}
    >
      <Heading>
        <Link variant="cardHeader" href={href}>
          {/* The details move under the title when both don't fit, e.g. with large text. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2">
            <span className="min-w-0 text-card-title font-extrabold wrap-anywhere italic">
              {title}
            </span>{" "}
            <span className="font-body text-meta font-regular text-muted not-italic">
              {status && <span className="font-semibold text-ink">{status} · </span>}
              {details}
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
        </Link>
      </Heading>
      {children !== undefined && <div className="px-4 *:*:last:border-b-0">{children}</div>}
    </article>
  );
}
