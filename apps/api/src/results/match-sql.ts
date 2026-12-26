// How a row of `matches`, under the alias `m`, reads as a neutral match. Contestant 1 is blue and
// 2 white (features/results-interface.md BR-RES-012).

export const MATCH_WINNER = "CASE m.winner WHEN 1 THEN 'blue' WHEN 2 THEN 'white' END";

const sideScore = (side: 1 | 2) => {
  const column = `m.contestant${String(side)}`;
  return `json_build_object('ippon', ${column}_ippon, 'wazaAri', ${column}_waza_ari,
    'yuko', ${column}_yuko, 'shido', COALESCE(${column}_shido, 0),
    'hansokuMake', COALESCE(${column}_hansoku_make, false))`;
};

/** A match with score data has these on both sides. */
const HAS_SCORE = [1, 2]
  .flatMap((side) => ["ippon", "waza_ari", "yuko"].map((of) => `m.contestant${String(side)}_${of}`))
  .map((column) => `${column} IS NOT NULL`)
  .join(" AND ");

/** Null without score data. */
export const MATCH_SCORE = `CASE WHEN ${HAS_SCORE}
      THEN json_build_object('blue', ${sideScore(1)}, 'white', ${sideScore(2)}) END`;
