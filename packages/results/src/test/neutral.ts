// Neutral results written by hand for the tests. The names are not people's: a ref is enough.
import type {
  ResultClass,
  ResultCompetitor,
  ResultMatch,
  ResultsSide,
  ResultSideScore,
  WinReason,
} from "../neutral.ts";

export const NO_SCORE: ResultSideScore = {
  ippon: 0,
  wazaAri: 0,
  yuko: 0,
  shido: 0,
  hansokuMake: false,
};

export const competitor = (
  ref: string,
  extra: Partial<ResultCompetitor> = {},
): ResultCompetitor => ({
  ref,
  firstName: ref,
  lastName: null,
  club: null,
  entryId: null,
  withdrawn: false,
  ...extra,
});

/** A competitor whom the source doesn't name. */
export const hidden = (ref: string) => competitor(ref, { firstName: null });

export const scheduled = (
  number: number,
  blue: string | null,
  white: string | null,
): ResultMatch => ({
  key: `a/${String(number)}`,
  number,
  status: "scheduled",
  blue,
  white,
  isBye: false,
  winner: null,
  winReason: null,
  techniqueType: null,
  goldenScore: false,
  durationSeconds: null,
  score: null,
  place: null,
});

export const bye = (number: number, ref: string, side: ResultsSide = "blue"): ResultMatch => ({
  ...scheduled(number, side === "blue" ? ref : null, side === "blue" ? null : ref),
  status: "finished",
  isBye: true,
});

type Way = "ippon" | "wazaAri" | "yuko" | Exclude<WinReason, "score">;

/** A match that the first of the two won. */
export function won(
  number: number,
  winner: string,
  loser: string,
  way: Way = "ippon",
  side: ResultsSide = "blue",
): ResultMatch {
  const isScore = way === "ippon" || way === "wazaAri" || way === "yuko";
  const own = isScore ? { ...NO_SCORE, [way]: 1 } : NO_SCORE;
  return {
    ...scheduled(number, side === "blue" ? winner : loser, side === "blue" ? loser : winner),
    status: "finished",
    winner: side,
    winReason: isScore ? "score" : way,
    score: side === "blue" ? { blue: own, white: NO_SCORE } : { blue: NO_SCORE, white: own },
  };
}

/** A finished class. The placements are refs by position: `[["a"], ["b"], ["c", "d"]]`. */
export function resultClass(
  matches: ResultMatch[],
  places: string[][],
  extra: Partial<ResultClass> = {},
): ResultClass {
  const refs = new Set(matches.flatMap((match) => [match.blue, match.white]));
  return {
    key: "a",
    name: "A",
    status: "finished",
    structure: null,
    competitors: [...refs].filter((ref) => ref !== null).map((ref) => competitor(ref)),
    placements: places.flatMap((shared, index) =>
      shared.map((ref) => ({ position: index + 1, ref })),
    ),
    matches,
    ...extra,
  };
}

/** The same numbers on every run (mulberry32). */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
  };
}
