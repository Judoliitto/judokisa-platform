import type { CSSProperties, ReactNode } from "react";
import { Check } from "lucide-react";
import { cx } from "../classes.ts";
import { matchMap, pick } from "./logic.ts";
import { CompetitorName } from "./Person.tsx";
import type { ResultsMatch, ResultsPool, ResultsPoolRow } from "./types.ts";
import { findCompetitor, nameOf, type ResultsView } from "./view.ts";

/** The standings points of a won match (BR-RES-034), from the results code; null if unknown. */
export type StandingsPoints = (match: ResultsMatch) => number | null;

export interface PoolTableProps {
  view: ResultsView;
  pool: ResultsPool;
  /** The class's matches; the pool's are picked by number. */
  matches: readonly ResultsMatch[];
  standingsPoints: StandingsPoints;
  /** Who went on to the semi-finals, marked in words. */
  advanced?: ReadonlySet<string>;
}

const CELL = "border-b border-line px-1 py-2 text-center align-middle tabular-nums";

/** Whether a match is left out of the standings (BR-RES-035). */
export function isVoidMatch(pool: ResultsPool, match: ResultsMatch): boolean {
  return pool.rows.some(
    (row) => row.withdrew && (row.ref === match.blue || row.ref === match.white),
  );
}

/**
 * Who met whom in a pool, with wins and standings points, in the order given (BR-RES-009).
 * A cell holds the points of the row's win over the column, not a match score.
 */
export function PoolTable({ view, pool, matches, standingsPoints, advanced }: PoolTableProps) {
  const { labels } = view;
  const fought = pick(pool.matches, matchMap(matches));

  /** The row's result against the column: what a cell shows, and what it says. */
  const result = (row: string, column: string): { shown: ReactNode; said: string; won?: true } => {
    const match = fought.find(
      (one) => [one.blue, one.white].includes(row) && [one.blue, one.white].includes(column),
    );
    if (!match) return { shown: "", said: labels.notFought };
    if (isVoidMatch(pool, match)) return { shown: "–", said: labels.notCounted };
    if (match.status === "in_progress") return { shown: "•", said: labels.inProgress };
    if (match.status !== "finished" || match.winner === null) {
      return { shown: "", said: labels.notFought };
    }
    if (match[match.winner] !== row) return { shown: "–", said: labels.loss };
    const points = standingsPoints(match);
    if (points === null) {
      return {
        shown: <Check aria-hidden="true" className="inline size-4" />,
        said: labels.win,
        won: true,
      };
    }
    return { shown: points, said: `${labels.standingsPoints(points)}, ${labels.win}`, won: true };
  };

  const cell = (row: string, column: string) => {
    if (row === column) {
      return (
        <td key={column} className={cx(CELL, "bg-surface")}>
          <span className="sr-only">–</span>
        </td>
      );
    }
    const { shown, said, won } = result(row, column);
    return (
      <td
        key={column}
        className={cx(CELL, won ? "bg-success-bg font-bold text-success-fg" : "text-muted")}
      >
        <span aria-hidden="true">{shown}</span>
        <span className="sr-only">{said}</span>
      </td>
    );
  };

  const winsOf = (row: ResultsPoolRow) => (row.withdrew ? "–" : row.wins);
  const pointsOf = (row: ResultsPoolRow) =>
    row.withdrew || row.points === null ? "–" : row.points;
  const rankOf = (row: ResultsPoolRow) =>
    row.rank === null ? (
      <>
        <span aria-hidden="true">–</span>
        <span className="sr-only">{labels.noRank}</span>
      </>
    ) : (
      `${String(row.rank)}.`
    );
  const marks = (ref: string, withdrew: boolean) => (
    <>
      {advanced?.has(ref) && (
        <span className="block text-label font-bold text-navy-600">{labels.advanced}</span>
      )}
      {withdrew && (
        <span className="block text-label font-bold text-warning-fg">{labels.withdrew}</span>
      )}
    </>
  );

  const head = "border-b border-border px-1 py-2 text-label font-bold text-muted";
  return (
    <div className="@container min-w-0">
      {/* With very large text a narrow phone has no room for the columns: the same as a list. */}
      <ol aria-label={labels.poolTableCaption(pool.name)} className="@table:hidden">
        {pool.rows.map((row) => (
          <li key={row.ref} className="border-b border-line py-2 wrap-anywhere hyphens-auto">
            <p className="font-semibold">
              {rankOf(row)} <CompetitorName view={view} competitor={row.ref} />
            </p>
            {marks(row.ref, row.withdrew)}
            <p>
              {labels.wins} {winsOf(row)} · {labels.pointsLong} {pointsOf(row)}
            </p>
            <ul className="text-meta text-muted">
              {pool.rows
                .filter((other) => other.ref !== row.ref)
                .map((other) => (
                  <li key={other.ref}>
                    {labels.versus(nameOf(view, other.ref))}: {result(row.ref, other.ref).said}
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ol>
      <div
        role="region"
        aria-label={labels.poolTableCaption(pool.name)}
        tabIndex={0}
        className="relative -mx-1 hidden min-w-0 overflow-x-auto p-1 @table:block"
      >
        <table
          className="w-full min-w-pool table-fixed border-collapse text-meta lg:text-body"
          style={{ "--columns": pool.rows.length } as CSSProperties}
        >
          <caption className="sr-only">{labels.poolTableCaption(pool.name)}</caption>
          <thead>
            <tr>
              <th scope="col" className={cx(head, "w-6 lg:w-10")}>
                <span className="sr-only">{labels.rank}</span>
              </th>
              <th
                scope="col"
                className="border-b border-border py-2 pr-1 text-left text-label font-bold text-muted"
              >
                {labels.competitor}
              </th>
              {pool.rows.map((row, index) => (
                <th key={row.ref} scope="col" className={cx(head, "w-8 lg:w-12")}>
                  <span aria-hidden="true">{index + 1}</span>
                  <span className="sr-only">{labels.versus(nameOf(view, row.ref))}</span>
                </th>
              ))}
              <th scope="col" className={cx(head, "w-10 lg:w-14")}>
                {labels.wins}
              </th>
              <th scope="col" className={cx(head, "w-10 lg:w-14")}>
                <span aria-hidden="true">{labels.points}</span>
                <span className="sr-only">{labels.pointsLong}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pool.rows.map((row) => {
              const club = findCompetitor(view, row.ref)?.club;
              return (
                <tr key={row.ref}>
                  <td className="border-b border-line py-2 font-bold">{rankOf(row)}</td>
                  <th
                    scope="row"
                    className="border-b border-line py-2 pr-1 text-left font-semibold wrap-anywhere hyphens-auto"
                  >
                    <CompetitorName view={view} competitor={row.ref} />
                    {/* On the phone the club is in the match list; here it is only read out. */}
                    {club && (
                      <span className="sr-only lg:not-sr-only lg:block lg:text-meta lg:font-regular lg:text-muted">
                        {club}
                      </span>
                    )}
                    {marks(row.ref, row.withdrew)}
                  </th>
                  {pool.rows.map((column) => cell(row.ref, column.ref))}
                  <td className={cx(CELL, "font-bold")}>{winsOf(row)}</td>
                  <td className={CELL}>{pointsOf(row)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
