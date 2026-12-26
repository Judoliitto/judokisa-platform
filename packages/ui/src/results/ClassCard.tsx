import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "../Link.tsx";

export interface ClassCardProps {
  /** E.g. "P15 −50 kg". */
  title: string;
  /** The class's page. */
  href: string;
  /** E.g. "7 kilpailijaa". */
  details: string;
  /** By where the card is. */
  headingLevel: 2 | 3;
  /** The placements (PlacementList), or a word such as "Kesken". */
  children: ReactNode;
}

/** A class of a competition's results: its heading is one link to the class. */
export function ClassCard({ title, href, details, headingLevel, children }: ClassCardProps) {
  const Heading = `h${String(headingLevel)}` as "h2" | "h3";
  return (
    <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-sm border border-line bg-bg">
      <Heading>
        <Link variant="cardHeader" href={href}>
          {/* The details move under the title when both don't fit, e.g. with large text. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2">
            <span className="min-w-0 text-card-title font-extrabold wrap-anywhere italic">
              {title}
            </span>{" "}
            <span className="font-body text-meta font-regular text-muted not-italic">
              {details}
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
        </Link>
      </Heading>
      <div className="px-4 *:*:last:border-b-0">{children}</div>
    </article>
  );
}
