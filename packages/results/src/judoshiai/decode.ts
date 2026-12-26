// What JudoShiai's numbers mean (results-judoshiai-files.md §4, research/judoshiai-integration.md
// §4.3). None of them leaves this folder (BR-RES-029).
import type {
  ResultMatch,
  ResultsSide,
  ResultSideScore,
  ResultsStatus,
  TechniqueType,
  WinReason,
} from "../neutral.ts";
import type { Category, Match } from "./files.ts";

/**
 * BR-RES-020: the colour of contestant 1. White is JudoShiai's default and what is used in Finland
 * (Q165). The files don't tell if a competition changed it.
 */
const SIDE_OF_FIRST = "white" satisfies ResultsSide;
const SIDE_OF_SECOND = "blue" satisfies ResultsSide;

/** In place of a competitor's number. */
const NOT_KNOWN_YET = 0;
const NOBODY = 1;

/** The points of a win by decision or fewer shidos. */
const DECISION_POINTS = 1;
const UNFOUGHT_MATCHES_LEFT = 4;
const DISQUALIFIED = 2;
const WITHDRAWN = 4;

const TECHNIQUES: Readonly<Record<number, TechniqueType>> = {
  1: "throw",
  2: "hold",
  3: "choke",
  4: "armlock",
};
const WALKOVER_CODES = [9, 12];
const HANSOKU_MAKE_CODE = 10;

const decodeScore = (score: number): ResultSideScore => ({
  ippon: (score >> 16) & 15,
  wazaAri: (score >> 12) & 15,
  yuko: (score >> 8) & 15,
  hansokuMake: (score & 8) !== 0,
  shido: score & 7,
});

/** BR-RES-038. */
export const isMarkedWithdrawn = (flags: number): boolean =>
  (flags & (DISQUALIFIED | WITHDRAWN)) !== 0;

/** BR-RES-037: only the points tell whether a match counts. */
export const isFought = (match: Match): boolean => match.points1 > 0 || match.points2 > 0;

/** BR-RES-037: with nobody on both sides there is no match. */
export const isNoMatch = (match: Match): boolean =>
  match.comp1 === NOBODY && match.comp2 === NOBODY;

export const isCompetitor = (ix: number): boolean => ix !== NOBODY && ix !== NOT_KNOWN_YET;

/**
 * BR-RES-038: without points, a match still waits if a contestant isn't known yet, or if both are
 * in the files (`canFight`) and neither has withdrawn.
 */
export const isWaiting = (match: Match, canFight: (ix: number) => boolean): boolean =>
  !isFought(match) &&
  [match.comp1, match.comp2].every((ix) => ix === NOT_KNOWN_YET || canFight(ix));

/**
 * BR-RES-038. JudoShiai goes on updating categories.json in the folder after "Print All", so its
 * state may be newer than the other files: `isBehind` tells that they were written before the
 * class was finished.
 */
export function classStatus(
  category: Category,
  { hasFought, isBehind }: { hasFought: boolean; isBehind: boolean },
): ResultsStatus {
  if (category.matchStatus === 0) return "scheduled";
  const hasMatchesLeft = (category.matchStatus & UNFOUGHT_MATCHES_LEFT) !== 0;
  if (!hasMatchesLeft && !isBehind) return "finished";
  return hasFought ? "in_progress" : "scheduled";
}

/** Who won: a disqualified contestant has lost, otherwise the points decide (BR-REC-014). */
function winnerNumber(match: Match, scores: readonly [ResultSideScore, ResultSideScore]) {
  const [first, second] = scores;
  if (first.hansokuMake !== second.hansokuMake) return first.hansokuMake ? 2 : 1;
  if (first.hansokuMake || match.points1 === match.points2) return null;
  return match.points1 > match.points2 ? 1 : 2;
}

function winReason(
  won: ResultSideScore,
  lost: ResultSideScore,
  { points, time, code }: { points: number; time: number; code: number },
): WinReason {
  if (won.ippon > 0 && time === 0 && WALKOVER_CODES.includes(code)) return "walkover";
  if (lost.shido >= 3 || lost.hansokuMake || (won.ippon > 0 && code === HANSOKU_MAKE_CODE)) {
    return "hansoku_make";
  }
  if (won.ippon > 0 || won.wazaAri >= 2) return "score";
  if (won.wazaAri > lost.wazaAri || won.yuko > lost.yuko) return "score";
  return points === DECISION_POINTS ? "decision" : "unknown";
}

type Outcome = Pick<
  ResultMatch,
  "status" | "winner" | "winReason" | "techniqueType" | "goldenScore" | "durationSeconds" | "score"
>;

const NO_OUTCOME: Outcome = {
  status: "scheduled",
  winner: null,
  winReason: null,
  techniqueType: null,
  goldenScore: false,
  durationSeconds: null,
  score: null,
};

/** BR-RES-020. */
function outcome(match: Match, regularTime: number): Outcome {
  const scores = [decodeScore(match.score1), decodeScore(match.score2)] as const;
  const [first, second] = scores;
  const goldenScore = (match.legend & 0x300) === 0x100;
  const code = match.legend & 0xff;
  const winner = winnerNumber(match, scores);
  const reason =
    winner === null
      ? first.hansokuMake
        ? "hansoku_make"
        : null
      : winReason(winner === 1 ? first : second, winner === 1 ? second : first, {
          points: winner === 1 ? match.points1 : match.points2,
          time: match.time,
          code,
        });
  let durationSeconds = match.time > 0 ? match.time : null;
  if (goldenScore) {
    // The time includes the regular time, which is 0 when JudoShiai doesn't know it.
    const isKnown = regularTime > 0 && match.time > regularTime;
    durationSeconds = isKnown ? match.time - regularTime : null;
  }
  return {
    status: "finished",
    winner: winner === null ? null : winner === 1 ? SIDE_OF_FIRST : SIDE_OF_SECOND,
    winReason: reason,
    techniqueType: reason === "score" ? (TECHNIQUES[code] ?? null) : null,
    goldenScore,
    durationSeconds,
    score: bySide(first, second),
  };
}

const bySide = <T>(first: T, second: T) => ({
  [SIDE_OF_FIRST]: first,
  [SIDE_OF_SECOND]: second,
});

/** A match in Judokisa's terms. `refOf` gives a competitor's ref in the class. */
export function decodeMatch(
  match: Match,
  category: Category,
  refOf: (ix: number) => string | null,
): ResultMatch {
  const isBye = match.comp1 === NOBODY || match.comp2 === NOBODY;
  const isKnown = match.comp1 !== NOT_KNOWN_YET && match.comp2 !== NOT_KNOWN_YET;
  const result: Outcome =
    isBye && isKnown
      ? { ...NO_OUTCOME, status: "finished" }
      : !isBye && isKnown && isFought(match)
        ? outcome(match, category.mtime)
        : NO_OUTCOME;
  return {
    key: `${String(category.ix)}/${String(match.number)}`,
    number: match.number,
    ...bySide(refOf(match.comp1), refOf(match.comp2)),
    isBye,
    ...result,
    place: null,
  };
}
