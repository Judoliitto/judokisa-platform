import type { ResultsWinningScore } from "./types.ts";

/** Every text of the results components, from the app's Finnish and English catalogues. */
export interface ResultsLabels {
  placements: string;
  /** The medal's accessible name, e.g. "3. sija". */
  place: (place: number) => string;
  otherCompetitors: (count: number) => string;
  noResults: string;
  /** "Kesken": a class that isn't finished and has no placements. */
  unfinished: string;
  /** That no matches were fought, in a class of one. */
  singleCompetitor: string;
  unnamed: string;

  matches: string;
  matchNumber: (number: number) => string;
  /** e.g. "Ott. 4". */
  matchShort: (number: number) => string;
  blue: string;
  white: string;
  blueGi: string;
  whiteGi: string;
  winner: string;
  /** A contestant who is not known yet. */
  notKnown: string;
  inProgress: string;
  notFought: string;
  /** The same in a finished class, where it won't be fought any more. */
  neverFought: string;
  /** Added to the name of the button that opens a match. */
  showMatch: string;
  /** The dialog's close button. */
  close: string;

  /** By the names in `structure.rounds`, e.g. quarter_final: "Puolivälierä". */
  rounds: Readonly<Record<string, string>>;
  /** The same as a choice of rounds, e.g. quarter_final: "Puolivälierät". */
  roundGroups: Readonly<Record<string, string>>;
  /** The group of choices of rounds, "Kierros". */
  round: string;
  medalMatches: string;
  repechage: string;
  repechageRound: (round: number) => string;
  bronzeMatch: string;
  repechageAndBronze: string;
  repechageBracket: (bronze: number) => string;
  /** Names the scrolling region of the bracket. */
  bracket: string;
  view: string;
  byRound: string;
  chart: string;
  /** e.g. "Suoraan jatkoon: 1 kilpailija". */
  byes: (count: number) => string;
  bye: string;
  winnerTo: (number: number, round: string) => string;
  loserTo: (number: number, round: string) => string;

  winningScores: Readonly<Record<ResultsWinningScore, string>>;
  /** The reason of "other", which is shown in its place (BR-RES-012), e.g. "Luovutus". */
  reasons: Readonly<Record<string, string>>;
  threeShidos: string;
  goldenScore: string;
  /** The letters of the penalties, S and H, explained above the matches with `scoreTerms`. */
  scoreShort: Readonly<Record<PenaltyKey, string>>;
  scoreTerms: Readonly<Record<ScoreKey, string>>;

  competitor: string;
  scores: string;
  decision: string;
  duration: string;

  pool: string;
  poolName: (name: string) => string;
  pools: string;
  poolMatches: string;
  playoff: string;
  poolTableCaption: (name: string) => string;
  rank: string;
  /** Read in place of a rank when no place was received. */
  noRank: string;
  versus: (name: string) => string;
  wins: string;
  points: string;
  pointsLong: string;
  win: string;
  loss: string;
  standingsPoints: (points: number) => string;
  notCounted: string;
  withdrew: string;
  advanced: string;
  /** How to read a pool table: what the cells hold, what a win gives, and the order. */
  poolKey: Readonly<Record<"cells" | "points" | "order", { term: string; text: string }>>;
  orderFromSource: string;
  orderCalculated: string;

  unknownStructure: string;
  bestOfThree: (name: string, wins: number, losses: number) => string;
  thirdNotNeeded: string;
}

export type PenaltyKey = "shido" | "hansokuMake";
export type ScoreKey = "ippon" | "wazaAri" | "yuko" | PenaltyKey;
