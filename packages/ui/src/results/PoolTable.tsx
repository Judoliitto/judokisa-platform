import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { cx } from "../classes.ts";
import { matchMap, pick } from "./logic.ts";
import { CompetitorName } from "./Person.tsx";
import type { ResultsMatch, ResultsPool } from "./types.ts";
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

  const cell = (row: string, column: string) => {
    if (row === column) {
      return (
        <td key={column} className={cx(CELL, "bg-line")}>
          <span className="sr-only">–</span>
        </td>
      );
    }
    const match = fought.find(
      (one) => [one.blue, one.white].includes(row) && [one.blue, one.white].includes(column),
    );
    const text = (visible: string, spoken: string) => (
      <td key={column} className={cx(CELL, "text-muted")}>
        <span aria-hidden="true">{visible}</span>
        <span className="sr-only">{spoken}</span>
      </td>
    );
    if (!match) return text("", labels.notFought);
    if (isVoidMatch(pool, match)) return text("–", labels.notCounted);
    if (match.status === "in_progress") return text("•", labels.inProgress);
    if (match.status !== "finished" || match.winner === null) return text("", labels.notFought);
    if (match[match.winner] !== row) return text("–", labels.loss);
    const points = standingsPoints(match);
    return (
      <td key={column} className={cx(CELL, "bg-success-bg font-bold text-success-fg")}>
        {points === null ? (
          <>
            <Check aria-hidden="true" className="inline size-4" />
            <span className="sr-only">{labels.win}</span>
          </>
        ) : (
          <>
            <span aria-hidden="true">{points}</span>
            <span className="sr-only">
              {labels.standingsPoints(points)}, {labels.win}
            </span>
          </>
        )}
      </td>
    );
  };

  const head = "border-b border-border px-1 py-2 text-label font-bold text-muted";
  return (
    <div
      role="region"
      aria-label={labels.poolTableCaption(pool.name)}
      tabIndex={0}
      className="min-w-0 overflow-x-auto p-1"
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
            <th scope="col" className={cx(head, "text-left")}>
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
                <td className="border-b border-line py-2 font-bold">
                  {row.rank === null ? (
                    <>
                      <span aria-hidden="true">–</span>
                      <span className="sr-only">{labels.noRank}</span>
                    </>
                  ) : (
                    `${String(row.rank)}.`
                  )}
                </td>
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
                  {advanced?.has(row.ref) && (
                    <span className="block text-label font-bold text-navy-600">
                      {labels.advanced}
                    </span>
                  )}
                  {row.withdrew && (
                    <span className="block text-label font-bold text-warning-fg">
                      {labels.withdrew}
                    </span>
                  )}
                </th>
                {pool.rows.map((column) => cell(row.ref, column.ref))}
                <td className={cx(CELL, "font-bold")}>{row.withdrew ? "–" : row.wins}</td>
                <td className={CELL}>{row.withdrew || row.points === null ? "–" : row.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
