import { Children, useId, type ReactNode } from "react";
import { Avatar } from "./Avatar.tsx";
import { cx } from "./classes.ts";
import { ReadOnlyNote } from "./ReadOnlyField.tsx";

export interface PeopleSectionProps {
  /** E.g. "Huoltajat". */
  title: string;
  /** The heading level of the title, by where the section sits. Default 2. */
  headingLevel?: 2 | 3;
  /** Why the reader can't act here, e.g. "Vain huoltaja voi muuttaa tätä.". */
  explanation?: ReactNode;
  /** Said in the rows' place when there are none, e.g. "Ei valmentajia.". */
  emptyText: string;
  /** PeopleRows. */
  children?: ReactNode;
}

/**
 * A headed list of people or clubs, e.g. a section of "Who can act for me" or the requests to
 * decide (design-system.md §5; delegations.md §5).
 */
export function PeopleSection({
  title,
  headingLevel = 2,
  explanation,
  emptyText,
  children,
}: PeopleSectionProps) {
  const headingId = useId();
  const Heading = `h${String(headingLevel)}` as "h2" | "h3";
  // toArray leaves out false and null, so a list of conditions can be empty.
  const rows = Children.toArray(children);
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <Heading
        id={headingId}
        className="border-b-2 border-line pb-1 text-card-title font-extrabold text-navy-600 uppercase italic wrap-anywhere hyphens-auto"
      >
        {title}
      </Heading>
      {explanation !== undefined && <ReadOnlyNote>{explanation}</ReadOnlyNote>}
      {rows.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line border-b border-line">{rows}</ul>
      ) : (
        <p className="border-b border-line py-3 text-muted">{emptyText}</p>
      )}
    </section>
  );
}

export interface PeopleRowProps {
  /** The person's or the club's name. */
  name: string;
  /** Initials before the name, for a person. */
  avatar?: boolean;
  /** A line under the name, e.g. "Pyytää huoltajaksesi". */
  details?: ReactNode;
  /** A StatusBadge chip. */
  badge?: ReactNode;
  /** More about the row, e.g. what a guardian may do. */
  children?: ReactNode;
  /** Buttons, each named for the row, e.g. aria-label "Hyväksy: Tiina Koskinen". */
  actions?: ReactNode;
  /** Why an action isn't offered on this row. */
  explanation?: ReactNode;
  /** Framed: it waits for the reader's decision. Say so in words too. */
  attention?: boolean;
}

export function PeopleRow({
  name,
  avatar = false,
  details,
  badge,
  children,
  actions,
  explanation,
  attention = false,
}: PeopleRowProps) {
  return (
    <li
      className={cx(
        "flex min-w-0 flex-col gap-2 py-3 wrap-anywhere hyphens-auto",
        attention && "my-2 rounded-sm border-2 border-warning-bar px-3",
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        {avatar && <Avatar name={name} tone="solid" />}
        <div className="flex min-w-0 flex-1 basis-20 flex-col">
          <p className="font-bold text-ink">{name}</p>
          {details !== undefined && <p className="text-meta text-muted">{details}</p>}
        </div>
        {badge}
      </div>
      {children !== undefined && <div className="text-meta">{children}</div>}
      {explanation !== undefined && <ReadOnlyNote>{explanation}</ReadOnlyNote>}
      {actions !== undefined && <div className="flex flex-wrap gap-3">{actions}</div>}
    </li>
  );
}
