import { Link } from "../Link.tsx";
import { findCompetitor, nameOf, type NameView } from "./view.ts";

/** A competitor's name: a link when the data says so, otherwise plain text (BR-RES-005). */
export function CompetitorName({
  view,
  competitor,
  isQuiet,
}: {
  view: NameView;
  competitor: string;
  /** The link in the colour of the text around it, as for who lost a match. */
  isQuiet?: boolean;
}) {
  const found = findCompetitor(view, competitor);
  const name = nameOf(view, competitor);
  return found?.name && found.publicPageId ? (
    <Link variant={isQuiet ? "quiet" : "inline"} href={view.competitorHref(found.publicPageId)}>
      {name}
    </Link>
  ) : (
    <span>{name}</span>
  );
}

/** The name over the club. */
export function Person({
  view,
  competitor,
  isQuiet,
}: {
  view: NameView;
  competitor: string;
  isQuiet?: boolean;
}) {
  const club = findCompetitor(view, competitor)?.club;
  return (
    <span className="flex min-w-0 flex-col items-start wrap-anywhere hyphens-auto">
      <CompetitorName view={view} competitor={competitor} {...(isQuiet && { isQuiet })} />
      {club && <span className="text-label font-regular text-muted lg:text-meta">{club}</span>}
    </span>
  );
}
