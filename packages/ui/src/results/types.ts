// The neutral results of one class, as `getClassResults` answers them
// (specs/features/results-interface.md §3.2). The components know nothing of where they came
// from.

export type ResultsStatus = "scheduled" | "in_progress" | "finished";
export type ResultsSide = "blue" | "white";
export type ResultsWinningScore = "ippon" | "waza_ari" | "yuko" | "other" | "not_available";

export interface ResultsCompetitor {
  /** Valid in this document only. */
  ref: string;
  /** null when no source has the name. */
  name: string | null;
  club?: string | null;
  /** Given only when the name is to be linked (BR-RES-004, BR-RES-005). */
  publicPageId?: string | null;
}

export interface ResultsPlacement {
  position: number;
  ref: string;
}

export interface ResultsSideScore {
  ippon: number;
  wazaAri: number;
  yuko: number;
  shido: number;
  hansokuMake: boolean;
}

export interface ResultsMatch {
  number: number;
  status: ResultsStatus;
  /** A competitor's ref; null when not known yet or a bye. */
  blue: string | null;
  white: string | null;
  isBye: boolean;
  winner: ResultsSide | null;
  winningScore: ResultsWinningScore | null;
  otherReason: string | null;
  goldenScore: boolean;
  durationSeconds: number | null;
  /** null without score data. */
  score: Record<ResultsSide, ResultsSideScore> | null;
}

export interface ResultsPoolRow {
  ref: string;
  wins: number;
  /** Standings points (BR-RES-034); null when a won match has no known winning score. */
  points: number | null;
  /** null without a received place. */
  rank: number | null;
  withdrew: boolean;
}

export interface ResultsPool {
  name: string;
  /** Match numbers. */
  matches: readonly number[];
  /** In the order to show them: the components never re-rank. */
  rows: readonly ResultsPoolRow[];
}

export interface ResultsStructure {
  kind: "knockout" | "pool" | "two_pools" | "best_of_three" | "unknown";
  /** From the first round to the final; matches from the top of the bracket down, byes included. */
  rounds?: readonly { name: string; matches: readonly number[] }[];
  /** The repechage's rounds in order. The bronze matches are their last stage. */
  repechage?: readonly { matches: readonly number[] }[];
  bronze?: readonly number[];
  pools?: readonly ResultsPool[];
}

export interface ClassResultsData {
  key: string;
  /** As received, e.g. "T18 -57". */
  name: string;
  status: ResultsStatus;
  competitors: readonly ResultsCompetitor[];
  placements: readonly ResultsPlacement[];
  matches: readonly ResultsMatch[];
  structure: ResultsStructure;
}
