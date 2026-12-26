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
