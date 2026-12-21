/**
 * Public competitions only (BR-CMP-001), as a condition on the competitions table under the
 * alias `table` (written in the source code, never request data).
 */
export function publicCondition(table: "c" | "p"): string {
  return `(${table}.status IN ('published', 'completed') OR (${table}.status = 'cancelled' AND ${table}.published_at IS NOT NULL))`;
}
