// Who won a match and by which score: the one place for BR-REC-014 and BR-REC-015, for the results
// pages and the competitor records alike (BR-RES-012).
import type { ResultMatch, ResultsSide, WinningScore, WinReason } from "./neutral.ts";

type Won = Pick<ResultMatch, "winner" | "winReason" | "score">;

const loserOf = ({ winner }: Won) => (winner === "blue" ? "white" : "blue");

/**
 * BR-REC-014: a match for the contestant on a side. When both are disqualified, both have lost.
 * null when neither won for another reason.
 */
export function matchResult(match: Won, side: ResultsSide): "win" | "loss" | null {
  if (match.winner !== null) return match.winner === side ? "win" : "loss";
  const isDisqualified = match.winReason === "hansoku_make" || match.score?.[side].hansokuMake;
  return isDisqualified ? "loss" : null;
}

/**
 * These are "other" whatever the scores: the source gives the winner an ippon for them, and may
 * not mark the loser. Three shidos are a hansoku-make, however they are received.
 */
const NOT_BY_SCORE: readonly (WinReason | null)[] = ["walkover", "hansoku_make", "shido"];

/** BR-RES-012, BR-REC-015: otherwise the scores decide. null when nobody won. */
export function winningScore(match: Won): WinningScore | null {
  if (match.winner === null) return null;
  const won = match.score?.[match.winner];
  const lost = match.score?.[loserOf(match)];
  if (NOT_BY_SCORE.includes(match.winReason)) return "other";
  if (!won || !lost) return "not_available";
  if (lost.hansokuMake) return "other";
  if (won.ippon >= 1 || won.wazaAri >= 2) return "ippon";
  if (won.wazaAri > lost.wazaAri) return "waza_ari";
  if (won.yuko > lost.yuko) return "yuko";
  return "other";
}

/** Why a match was won when the winning score is "other", or why nobody won; null if unknown. */
export function otherReason(match: Won): WinReason | null {
  if (match.winner !== null && winningScore(match) !== "other") return null;
  const { winReason } = match;
  if (winReason !== null && winReason !== "score" && winReason !== "unknown") return winReason;
  return match.winner !== null && match.score?.[loserOf(match)].hansokuMake ? "hansoku_make" : null;
}

const POINTS = { ippon: 100, waza_ari: 10, yuko: 1, decision: 0 };

/**
 * BR-RES-034: the standings points of a winning score, with the reason of "other", as the public
 * answers give them. null when nobody won or the winning score isn't known.
 */
export function pointsFor(score: WinningScore | null, reason: string | null): number | null {
  if (score === null || score === "not_available") return null;
  if (score !== "other") return POINTS[score];
  switch (reason) {
    case "decision":
      return POINTS.decision;
    case "hansoku_make":
    case "shido":
    case "walkover":
    case "withdrawal":
      return POINTS.ippon;
    default:
      return null;
  }
}

/** The standings points that the winner of a match gets, from the deciding score only. */
export function standingsPoints(match: Won): number | null {
  return pointsFor(winningScore(match), otherReason(match));
}
