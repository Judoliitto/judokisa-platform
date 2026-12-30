import type { ReactNode } from "react";
import { cx } from "./classes.ts";

export interface CardProps {
  /** The heading, e.g. a person or a competition. Without it the card has only its rows. */
  title?: ReactNode;
  /** The heading level by where the card is. Default 2. */
  headingLevel?: 2 | 3;
  /** Before the heading, e.g. an Avatar. */
  leading?: ReactNode;
  /** A line under the heading, e.g. "12.12.2026 · Tampere". */
  details?: ReactNode;
  /** A highlighted line under the details, e.g. "Muutokset 5.12.2026 asti". */
  note?: ReactNode;
  /** success: something can still be done. muted: it no longer can. The words say which. */
  noteTone?: "success" | "muted";
  /** A navy frame, for what the user is about to confirm. */
  emphasis?: boolean;
  /** CardRows, or content with its own padding. */
  children: ReactNode;
}

/** A framed group with a heading and its rows (design-system.md §5): F4's person, review and
 * My registrations blocks. */
export function Card({
  title,
  headingLevel = 2,
  leading,
  details,
  note,
  noteTone = "success",
  emphasis = false,
  children,
}: CardProps) {
  const Heading = `h${String(headingLevel)}` as "h2" | "h3";
  return (
    <section
      className={cx(
        "flex min-w-0 flex-col overflow-hidden rounded-lg bg-bg shadow-card lg:rounded-sm",
        emphasis ? "border-2 border-navy-600" : "border border-line",
      )}
    >
      {title !== undefined && (
        <div className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
          {leading}
          <div className="flex min-w-0 flex-col wrap-anywhere hyphens-auto">
            <Heading className="text-athlete font-extrabold text-ink italic">{title}</Heading>
            {details !== undefined && <p className="text-meta text-muted">{details}</p>}
            {note !== undefined && (
              <p
                className={cx(
                  "text-meta font-bold",
                  noteTone === "success" ? "text-success-fg" : "text-muted",
                )}
              >
                {note}
              </p>
            )}
          </div>
        </div>
      )}
      <div className="flex flex-col divide-y divide-line">{children}</div>
    </section>
  );
}

export interface CardRowProps {
  /** E.g. the person's name. */
  title: ReactNode;
  /** E.g. "P11 · U11 pojat −30 kg". */
  details?: ReactNode;
  /** At the end of the row, e.g. a StatusBadge chip. */
  badge?: ReactNode;
  /** Buttons for this row. Name each for the row, e.g. aria-label "Muuta: Eetu Lehtinen". */
  actions?: ReactNode;
  /** Below, e.g. warnings or the reason a registration failed. */
  children?: ReactNode;
}

export function CardRow({ title, details, badge, actions, children }: CardRowProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-col wrap-anywhere hyphens-auto">
          <p className="font-bold text-ink">{title}</p>
          {details !== undefined && <p className="text-meta text-muted">{details}</p>}
        </div>
        {badge}
      </div>
      {children}
      {actions !== undefined && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}
