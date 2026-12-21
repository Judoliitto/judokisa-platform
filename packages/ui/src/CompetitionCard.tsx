import { ChevronRight, TriangleAlert } from "lucide-react";
import { cx } from "./classes.ts";
import { DateBlock, type DateBlockProps } from "./DateBlock.tsx";
import { Link } from "./Link.tsx";
import { StatusBadge, type StatusTone } from "./StatusBadge.tsx";

export interface CompetitionCardProps {
  /** The competition page. */
  href: string;
  /** The competition's name (not translated). */
  name: string;
  /** Date, city and level as one line, e.g. "la 12.12.2026 · Tampere · SC". */
  details: string;
  dateBlock: DateBlockProps;
  /** The competition's or its registration's state, in words. */
  status: { tone: StatusTone; label: string };
  /** What still needs doing, after the state, e.g. "3 kohtaa puuttuu julkaisusta". */
  warning?: string | undefined;
  /** Cancelled: the name is struck through and the date block muted; say so in `status`. */
  cancelled?: boolean;
  /** The heading level of the name, by where the card sits. Default 3. */
  headingLevel?: 2 | 3 | 4;
}

/**
 * A competition in the calendar (prototype calendar rows; design-system.md §5): date block,
 * name, details, state, and a chevron. The whole card opens the competition; the link is the
 * name, so a screen reader hears the name first and the state after it.
 */
export function CompetitionCard({
  href,
  name,
  details,
  dateBlock,
  status,
  warning,
  cancelled = false,
  headingLevel = 3,
}: CompetitionCardProps) {
  const Heading = `h${String(headingLevel)}` as "h2" | "h3" | "h4";
  // Wraps when large text leaves no room for the words beside the date block (BR-UI-008).
  return (
    <article className="relative flex flex-wrap items-center gap-4 py-4 lg:gap-5 lg:py-5">
      <DateBlock {...dateBlock} />
      <div className="flex min-w-0 flex-1 basis-20 flex-col gap-1 lg:flex-row lg:items-center lg:gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Heading
            className={cx(
              "font-display text-card-title font-extrabold italic",
              cancelled ? "text-muted" : "text-ink",
            )}
          >
            <Link variant="card" href={href}>
              {cancelled ? <s>{name}</s> : name}
            </Link>
          </Heading>
          <p className="text-meta text-muted">{details}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 lg:shrink-0 lg:justify-end">
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
          {warning && (
            <span className="inline-flex min-w-0 items-center gap-2 text-meta font-bold text-warning-fg">
              <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 hyphens-auto wrap-anywhere">{warning}</span>
            </span>
          )}
        </div>
      </div>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
    </article>
  );
}
