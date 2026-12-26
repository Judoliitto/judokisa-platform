import type { ResultMatch, WinningScore, WinReason } from "./neutral.ts";

type Won = Pick<ResultMatch, "winner" | "winReason" | "score">;

const loserOf = ({ winner }: Won) => (winner === "blue" ? "white" : "blue");

/** BR-RES-012, BR-REC-015: the scores decide. null when nobody won. */
export function winningScore(match: Won): WinningScore | null {
  if (match.winner === null) return null;
  const won = match.score?.[match.winner];
  const lost = match.score?.[loserOf(match)];
  if (match.winReason === "hansoku_make" || match.winReason === "walkover") return "other";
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
 * BR-RES-034: the standings points that the winner gets, from the deciding score only. null when
 * nobody won or the winning score isn't known.
 */
export function standingsPoints(match: Won): number | null {
  const score = winningScore(match);
  if (score === null || score === "not_available") return null;
  if (score !== "other") return POINTS[score];
  switch (otherReason(match)) {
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
