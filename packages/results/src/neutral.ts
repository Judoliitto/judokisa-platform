// The neutral results that every adapter gives (specs/features/results-interface.md §3.1) and the
// structure that the pages draw (§3.2). The names are those of domain-model.md §7.

export type ResultsStatus = "scheduled" | "in_progress" | "finished";
export type ResultsSide = "blue" | "white";
export type StructureKind = "knockout" | "pool" | "two_pools" | "best_of_three" | "unknown";
export type RoundName =
  "round_1" | "round_2" | "quarter_final" | "semi_final" | "final" | "repechage" | "bronze";
export type TechniqueType = "throw" | "hold" | "choke" | "armlock";
export type WinningScore = "ippon" | "waza_ari" | "yuko" | "other" | "not_available";
export type WinReason =
  | "score"
  | "walkover"
  | "withdrawal"
  | "hansoku_make"
  | "decision"
  /** A win by the opponent's three shidos. */
  | "shido"
  | "both_no_show"
  | "unknown";

/** Results of one competition from one source. */
export interface CompetitionResults {
  source: "judoshiai_files";
  classes: readonly ResultClass[];
}

export interface ResultClass {
  /** The same when the same source sends the class again; opaque (BR-RES-030). */
  key: string;
  /** As received, e.g. "T18-57". */
  name: string;
  status: ResultsStatus;
  /** null when the source doesn't give it: `workOutStructure` then does (BR-RES-014). */
  structure: StructureKind | null;
  competitors: readonly ResultCompetitor[];
  /** In order of position. */
  placements: readonly ResultPlacement[];
  /** In number order. Matches with nobody on either side are left out. */
  matches: readonly ResultMatch[];
}

export interface ResultCompetitor {
  /** Valid in this class only. */
  ref: string;
  /** As received. Both names are null when no source has them (BR-RES-019). */
  firstName: string | null;
  lastName: string | null;
  club: string | null;
  /** Lower-case UUID. Not checked: it may be of no entry of this competition (BR-RES-021). */
  entryId: string | null;
  /** The source marks them as withdrawn or disqualified; not which, or when (BR-RES-035). */
  withdrawn: boolean;
}

export interface ResultPlacement {
  position: number;
  ref: string;
}

export interface ResultSideScore {
  ippon: number;
  wazaAri: number;
  yuko: number;
  shido: number;
  hansokuMake: boolean;
}

export interface ResultMatch {
  /** As the class's key; unique among the competition's results. */
  key: string;
  number: number;
  status: ResultsStatus;
  /** A competitor's ref by the colour they wore; null when not known yet or a bye. */
  blue: string | null;
  white: string | null;
  isBye: boolean;
  /** null also in a finished match that neither won, and in a bye. */
  winner: ResultsSide | null;
  winReason: WinReason | null;
  techniqueType: TechniqueType | null;
  goldenScore: boolean;
  /** The length of golden score alone when there was one. */
  durationSeconds: number | null;
  /** null without score data. */
  score: Readonly<Record<ResultsSide, ResultSideScore>> | null;
  /** null when not known. */
  place: MatchPlace | null;
}

/** Where a match belongs in the structure of its class. */
export interface MatchPlace {
  phase: "main" | "pool" | "repechage" | "bronze";
  /** "A" or "B" in a pool. */
  pool: string | null;
  round: RoundName | null;
  /** From 1 at the top of the bracket down, in the main bracket and among the bronze matches. */
  slot: number | null;
}

/** The structure as the pages draw it (results-interface.md §3.2). All matches by number. */
export interface ClassStructure {
  kind: StructureKind;
  /** From the first round to the final; matches from the top of the bracket down. */
  rounds?: { name: RoundName; matches: number[] }[];
  repechage?: { matches: number[] }[];
  bronze?: number[];
  pools?: ClassPool[];
}

export interface ClassPool {
  name: string;
  matches: number[];
  /** In the order to show them. */
  rows: PoolRow[];
}

export interface PoolRow {
  ref: string;
  /** Without the matches of those who withdrew (BR-RES-035). */
  wins: number;
  /** Standings points (BR-RES-034); null when a won match has no known winning score. */
  points: number | null;
  /**
   * In a single pool the received place, never a calculated one (BR-RES-002, BR-RES-009): null
   * without one. In two pools the calculated order (BR-RES-010): null for who withdrew.
   */
  rank: number | null;
  withdrew: boolean;
}

export type ResultsWarningCode =
  /** The placements don't agree with the matches, for example from an old file. */
  | "placements_disagree"
  /** Competitors whom the source doesn't name. */
  | "unknown_competitor"
  | "unfinished_class"
  /** Whether the results are of this competition can't be checked by their date. */
  | "date_unreadable";

/** To be accepted before publishing (BR-RES-018). Never holds a name or another received value. */
export interface ResultsWarning {
  code: ResultsWarningCode;
  /** null when it is about the whole competition. */
  classKey: string | null;
  count: number;
}
