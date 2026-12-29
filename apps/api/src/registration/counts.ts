// The cached counts of registered entries (features/registration.md §3, BR-REG-014).
import type { Tx } from "@judokisa/db";

/** A registered entry that takes a place in its category (1) or gives it back (-1). */
export interface PlaceChange {
  readonly categoryId: string;
  readonly change: 1 | -1;
}

const sum = (changes: readonly PlaceChange[]) =>
  changes.reduce((total, { change }) => total + change, 0);

/**
 * Updates the cached counts. Call it in every write that touches entries, also without changes:
 * the competition's row is always written, so of two simultaneous requests one conflicts, is
 * retried and sees the other's entries (BR-REG-010, BR-REG-014). The versions (`updated_at`)
 * stay: an entry is no edit of the competition or the category.
 */
export async function changeCounts(
  tx: Tx,
  competitionId: string,
  changes: readonly PlaceChange[],
): Promise<void> {
  const total = tx.query(
    "UPDATE competitions SET registered_count = registered_count + $2 WHERE id = $1",
    [competitionId, sum(changes)],
  );
  const byCategory = [...Map.groupBy(changes, ({ categoryId }) => categoryId)];
  if (!byCategory.length) {
    await total;
    return;
  }
  const values = byCategory.flatMap(([categoryId, changes]) => [categoryId, sum(changes)]);
  const tuples = byCategory.map(
    (_, index) => `($${String(index * 2 + 1)}::uuid, $${String(index * 2 + 2)}::integer)`,
  );
  const inCategories = tx.query(
    `UPDATE categories AS c SET registered_count = c.registered_count + changed.count
       FROM (VALUES ${tuples.join(", ")}) AS changed (id, count)
      WHERE c.id = changed.id`,
    values,
  );
  await Promise.all([total, inCategories]);
}
