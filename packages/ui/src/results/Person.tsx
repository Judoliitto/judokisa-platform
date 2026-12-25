import { Link } from "../Link.tsx";
import { findCompetitor, nameOf, type ResultsView } from "./view.ts";

/** A competitor's name: a link when the data says so, otherwise plain text (BR-RES-005). */
export function CompetitorName({ view, competitor }: { view: ResultsView; competitor: string }) {
  const found = findCompetitor(view, competitor);
  const name = nameOf(view, competitor);
  return found?.name && found.publicPageId ? (
    <Link href={view.competitorHref(found.publicPageId)}>{name}</Link>
  ) : (
    <span>{name}</span>
  );
}

/** The name over the club. */
export function Person({ view, competitor }: { view: ResultsView; competitor: string }) {
  const club = findCompetitor(view, competitor)?.club;
  return (
    <span className="flex min-w-0 flex-col items-start wrap-anywhere hyphens-auto">
      <CompetitorName view={view} competitor={competitor} />
      {club && <span className="text-label font-regular text-muted lg:text-meta">{club}</span>}
    </span>
  );
}
