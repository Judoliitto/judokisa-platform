// Evidence for Q164: which way of counting standings points gives the places that a pool received.
import { winnerOf, Places } from "../src/matches.ts";
import type { ResultClass, ResultMatch, ResultSideScore } from "../src/neutral.ts";
import { calculatedOrder, standings, withdrawnFrom } from "../src/pool.ts";
import { standingsPoints } from "../src/scoring.ts";

/** The points that one contestant gets from a match; null when it isn't known. */
type Scoring = (match: ResultMatch, ref: string) => number | null;

const scoreOf = ({ ippon, wazaAri, yuko }: ResultSideScore) =>
  ippon > 0 || wazaAri > 1 ? 100 : Math.min(100, wazaAri * 10 + yuko);

/** JudoShiai's Finnish default: a yuko gives nothing. */
const DEFAULT_POINTS = new Map([
  [100, 10],
  [10, 1],
  [1, 0],
  [0, 0],
]);

const SCORINGS: Readonly<Record<string, Scoring>> = {
  "100/10/1/0": (match, ref) => (winnerOf(match) === ref ? standingsPoints(match) : 0),
  "10/1/0/0": (match, ref) =>
    winnerOf(match) === ref ? (DEFAULT_POINTS.get(standingsPoints(match) ?? -1) ?? null) : 0,
  // As the IJF counts: also the loser's scores and those that didn't decide.
  "all scores": (match, ref) => {
    const won = winnerOf(match) === ref ? standingsPoints(match) : 0;
    const own = match.score?.[match.blue === ref ? "blue" : "white"];
    return won === null || !own ? null : Math.max(won, scoreOf(own));
  },
};

/** The places are in the calculated order, are so but some are equal in it, or are not. */
function compare(resultClass: ResultClass, scoring: Scoring): "same" | "tied" | "other" {
  const { matches } = resultClass;
  const places = new Places(resultClass);
  const withdrawn = withdrawnFrom(matches, resultClass, places);
  const counted = matches.filter(
    (match) =>
      match.status === "finished" &&
      ![match.blue, match.white].some((ref) => ref !== null && withdrawn.has(ref)),
  );
  const rows = standings(matches, withdrawn).map((row) => ({
    ...row,
    points: counted
      .filter((match) => match.blue === row.ref || match.white === row.ref)
      .map((match) => scoring(match, row.ref))
      .reduce<number | null>((sum, one) => (sum === null || one === null ? null : sum + one), 0),
  }));
  const groups = calculatedOrder(rows, matches).map((group) =>
    group.map((row) => places.of(row.ref) ?? Infinity),
  );
  const isInOrder = groups.every(
    (group, index) => Math.max(...(groups[index - 1] ?? [0])) < Math.min(...group),
  );
  if (!isInOrder) return "other";
  return groups.some((group) => group.length > 1) ? "tied" : "same";
}

/** One name for each finished pool with places and each scoring, to be counted. */
export const comparePools = (classes: readonly ResultClass[]): string[] =>
  classes
    .filter((one) => one.structure === "pool" && one.status === "finished")
    .filter((one) => one.placements.length > 0)
    .flatMap((one) => {
      const found = Object.entries(SCORINGS).map(
        ([name, scoring]) => [name, compare(one, scoring)] as const,
      );
      const isTelling = new Set(found.map(([, answer]) => answer)).size > 1;
      return [
        ...found.map(([name, answer]) => `pool ${name} ${answer}`),
        ...(isTelling ? [`pool telling ${found.map((each) => each.join(" ")).join(", ")}`] : []),
      ];
    });
