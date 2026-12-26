import { ChevronDown } from "lucide-react";
import { cx } from "../classes.ts";
import { Medal } from "../Medal.tsx";
import { Person } from "./Person.tsx";
import type { ResultsPlacement } from "./types.ts";
import type { ResultsLabels } from "./labels.ts";
import { nameOf, type NameView, type ResultsView } from "./view.ts";

export interface PlacementListProps {
  view: NameView & { labels: Pick<ResultsLabels, "place"> };
  /** As received; shared places have the same number. */
  placements: readonly ResultsPlacement[];
  /** Two columns from md, as on the class page. */
  isWide?: boolean;
}

/** Placements as a list, each with a medal that carries the place number. */
export function PlacementList({ view, placements, isWide = false }: PlacementListProps) {
  return (
    <ol className={cx("grid gap-x-10", isWide && "md:grid-cols-2")}>
      {placements
        .toSorted((a, b) => a.position - b.position)
        .map(({ position, ref }) => (
          <li key={ref} className="flex min-h-14 items-center gap-3 border-b border-line py-2">
            <Medal place={position} label={view.labels.place(position)} />
            <span className="min-w-0 font-semibold">
              <Person view={view} competitor={ref} />
            </span>
          </li>
        ))}
    </ol>
  );
}

/** A disclosure of competitors without a place or with a bye. */
export function CompetitorDisclosure({
  view,
  summary,
  competitors,
}: {
  view: ResultsView;
  summary: string;
  competitors: readonly string[];
}) {
  if (competitors.length === 0) return null;
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-navy-600">
        {summary}
        <ChevronDown aria-hidden="true" className="size-5 group-open:rotate-180" />
      </summary>
      <ul className="grid gap-x-10 md:grid-cols-2">
        {competitors
          .toSorted((a, b) => nameOf(view, a).localeCompare(nameOf(view, b), "fi"))
          .map((ref) => (
            <li key={ref} className="border-b border-line py-2">
              <Person view={view} competitor={ref} />
            </li>
          ))}
      </ul>
    </details>
  );
}
