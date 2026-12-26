// Which results count (features/results-interface.md BR-RES-024, BR-RES-027).

/**
 * A condition that is true when the row of `matches` or `placements` under `row` is of the results
 * that its competition shows. A seeded row, which has no set, counts while there are none. `row`
 * is an alias written in the source code, never request data.
 */
export function shownResultsCondition(row: string): string {
  return `${row}.result_set_id IS NOT DISTINCT FROM (
    SELECT shown.current_result_set_id FROM competition_results shown
     WHERE shown.competition_id = ${row}.competition_id)`;
}

/**
 * A condition that is true when results have been published for the competition under `competition`,
 * an alias written in the source code (BR-RES-001). Seeded rows without a set aren't such results:
 * they have no classes to show.
 */
export function hasResultsCondition(competition: string): string {
  return `EXISTS (SELECT 1 FROM competition_results shown
     WHERE shown.competition_id = ${competition}.id)`;
}
