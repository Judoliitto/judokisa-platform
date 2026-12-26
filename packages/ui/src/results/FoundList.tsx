import { ChevronRight } from "lucide-react";
import { Link } from "../Link.tsx";
import { Medal } from "../Medal.tsx";
import type { ResultsLabels } from "./labels.ts";
import { Person } from "./Person.tsx";
import type { NameView } from "./view.ts";

export interface FoundRow {
  /** Unique in the list. */
  id: string;
  position: number;
  /** The competitor's ref in `view`. */
  competitor: string;
  view: NameView;
  /** E.g. "P15 −50 kg". */
  className: string;
  classHref: string;
}

export interface FoundListProps {
  rows: readonly FoundRow[];
  /** The medal's accessible name, e.g. "3. sija". */
  place: ResultsLabels["place"];
}

/** Competitors found across classes: the place, name and club, and the way to the class. */
export function FoundList({ rows, place }: FoundListProps) {
  return (
    <ul className="lg:w-2/3">
      {rows.map((row) => (
        <li key={row.id} className="flex min-h-16 items-center gap-3 border-b border-line py-2">
          <Medal place={row.position} label={place(row.position)} />
          {/* The class moves under the name when both don't fit. */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
            <span className="min-w-0 font-semibold">
              <Person view={row.view} competitor={row.competitor} />
            </span>
            <Link variant="action" href={row.classHref}>
              {row.className}
              <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
