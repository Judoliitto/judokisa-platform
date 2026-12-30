// What the results components work out from the neutral results: texts of a match, and how the
// matches of a bracket or a pool hang together. Pure functions. Places are never re-ranked.
import type { ResultsLabels } from "./labels.ts";
import type {
  ClassResultsData,
  ResultsMatch,
  ResultsPool,
  ResultsSide,
  ResultsStructure,
} from "./types.ts";

export const SIDES = ["blue", "white"] as const satisfies readonly ResultsSide[];

export function formatDuration(seconds: number): string {
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, "0")}`;
}

export interface MatchOutcome {
  /** The winning score, or the reason of "other" (BR-RES-012). */
  decision: string;
  /** "3 shidoa". */
  note: string | null;
  isGoldenScore: boolean;
  /** null for a walkover or without a time. */
  duration: string | null;
  isWalkover: boolean;
}

export function matchOutcome(match: ResultsMatch, labels: ResultsLabels): MatchOutcome | null {
  if (match.status !== "finished" || match.isBye) return null;
  const reason = match.otherReason === null ? undefined : labels.reasons[match.otherReason];
  const score = match.winningScore === null ? undefined : labels.winningScores[match.winningScore];
  const decision = (match.winningScore === "other" ? reason : undefined) ?? score ?? reason;
  if (decision === undefined) return null;
  const isWalkover = match.otherReason === "walkover";
  const loser = match.winner === "blue" ? "white" : "blue";
  const shidos = match.winner === null ? 0 : (match.score?.[loser].shido ?? 0);
  return {
    decision,
    note: shidos >= 3 ? labels.threeShidos : null,
    isGoldenScore: match.goldenScore,
    duration:
      isWalkover || match.durationSeconds === null ? null : formatDuration(match.durationSeconds),
    isWalkover,
  };
}

export type Matches = ReadonlyMap<number, ResultsMatch>;

export const matchMap = (matches: readonly ResultsMatch[]): Matches =>
  new Map(matches.map((match) => [match.number, match]));

export const inNumberOrder = (matches: readonly ResultsMatch[]): ResultsMatch[] =>
  matches.toSorted((a, b) => a.number - b.number);

export const pick = (numbers: readonly number[], matches: Matches): ResultsMatch[] =>
  numbers.flatMap((number) => matches.get(number) ?? []);

const winnerRef = (match: ResultsMatch) => (match.winner === null ? null : match[match.winner]);

/**
 * BR-RES-008, BR-RES-011: whether the rounds form a bracket that can be drawn, each round half
 * the one before it and ending in one final. Otherwise the matches are listed: a bracket is
 * never guessed.
 */
export function isBracket(structure: ResultsStructure, matches: Matches): boolean {
  const rounds = structure.rounds ?? [];
  return (
    rounds.length > 0 &&
    rounds.at(-1)?.matches.length === 1 &&
    rounds.every(
      (round, index) =>
        round.matches.every((number) => matches.has(number)) &&
        (index === 0 || rounds[index - 1]?.matches.length === 2 * round.matches.length),
    )
  );
}

export interface BracketNode {
  match: ResultsMatch;
  feeders: BracketNode[];
}

/** The main bracket from the final down: position n is fed by positions 2n−1 and 2n. */
export function mainBracket(structure: ResultsStructure, matches: Matches): BracketNode {
  const rounds = structure.rounds ?? [];
  const node = (round: number, position: number): BracketNode => ({
    // isBracket has checked that every one is there.
    match: matches.get(rounds[round]?.matches[position] as number) as ResultsMatch,
    feeders: round === 0 ? [] : [node(round - 1, 2 * position), node(round - 1, 2 * position + 1)],
  });
  return node(rounds.length - 1, 0);
}

/**
 * BR-RES-008: the repechage as one bracket to each bronze match, fed by the repechage matches
 * its contestants won, or went past with a bye, just before it. null when they don't form such
 * brackets.
 */
export function repechageBrackets(
  structure: ResultsStructure,
  matches: Matches,
): BracketNode[] | null {
  const stages = (structure.repechage ?? []).map((stage) => new Set(stage.matches));
  // A match that feeds two others makes this longer than the set of them.
  const used: number[] = [];
  const node = (match: ResultsMatch, below: number): BracketNode => ({
    match,
    feeders: SIDES.flatMap((side) => {
      const ref = match[side];
      if (ref === null) return [];
      for (let stage = below - 1; stage >= 0; stage -= 1) {
        const fed = pick([...(stages[stage] ?? [])], matches).find(
          (earlier) => goneOn(earlier) === ref,
        );
        if (fed) {
          used.push(fed.number);
          return [node(fed, stage)];
        }
      }
      return [];
    }),
  });
  const trees = pick(structure.bronze ?? [], matches).map((bronze) => node(bronze, stages.length));
  const count = stages.reduce((sum, stage) => sum + stage.size, 0);
  const isTree = used.length === count && new Set(used).size === count;
  return isTree && trees.length > 0 ? trees : null;
}

/** Who goes on from a match: its winner, or the one in a bye, which nobody fought. */
export const goneOn = (match: ResultsMatch): string | null =>
  match.isBye ? (match.blue ?? match.white) : winnerRef(match);

/**
 * Who can still win a bracket, of those who have gone on from a match: both semi-final winners
 * until the final is over, then only its winner.
 */
export function contenders({ match, feeders }: BracketNode): ReadonlySet<string> {
  const ref = goneOn(match);
  return new Set(ref === null ? feeders.flatMap((feeder) => [...contenders(feeder)]) : [ref]);
}

export const depthOf = (node: BracketNode): number => 1 + Math.max(0, ...node.feeders.map(depthOf));

/** The match `ref` fights next after the match `after`. */
export function nextMatch(
  ref: string | null,
  after: number,
  matches: readonly ResultsMatch[],
): ResultsMatch | undefined {
  if (ref === null) return undefined;
  return inNumberOrder(matches).find(
    (match) => match.number > after && !match.isBye && (match.blue === ref || match.white === ref),
  );
}

/**
 * BR-RES-009: whether wins, standings points and the match between two who are equal give the
 * received order. When they don't, the order stays and the page says where it is from.
 */
export function isPoolOrderExplained(pool: ResultsPool, matches: Matches): boolean {
  const rows = pool.rows.filter((row) => !row.withdrew);
  const fought = pick(pool.matches, matches);
  return rows.every((row, index) => {
    const above = rows[index - 1];
    if (!above) return true;
    if (above.wins !== row.wins) return above.wins > row.wins;
    // Unknown points can't separate two: they count as equal on points.
    if (above.points !== null && row.points !== null && above.points !== row.points) {
      return above.points > row.points;
    }
    // With unknown points in the pair, anyone with the same wins may be equal to it.
    const equal = rows.filter(
      (other) =>
        other.wins === row.wins &&
        (other.points === null ||
          above.points === null ||
          row.points === null ||
          other.points === row.points),
    );
    return (
      equal.length === 2 &&
      fought.some(
        (match) =>
          winnerRef(match) === above.ref && (match.blue === row.ref || match.white === row.ref),
      )
    );
  });
}

/** The wins of each contestant of a best of three, the winner first. */
export function bestOfThreeScore(
  data: ClassResultsData,
): { ref: string; wins: number; losses: number } | null {
  const wins = new Map<string, number>();
  for (const match of data.matches) {
    const ref = winnerRef(match);
    if (ref !== null) wins.set(ref, (wins.get(ref) ?? 0) + 1);
  }
  const ranked = [...wins].toSorted((a, b) => b[1] - a[1]);
  const first = ranked.at(0);
  if (first === undefined || first[1] < 2) return null;
  return { ref: first[0], wins: first[1], losses: ranked.at(1)?.[1] ?? 0 };
}
