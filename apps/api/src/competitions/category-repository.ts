import { isUuidV7, type Tx } from "@judokisa/db";
import type { Database } from "../route.ts";
import { categoryItem, type CategoryRow, type WeightClassRow } from "./categories.ts";
import type { CategoryFields } from "./category-input.ts";
import { insertRows } from "./creation-repository.ts";

export async function categoryScope(db: Database, id: string) {
  if (!isUuidV7(id)) return null;
  const {
    rows: [row],
  } = await db.query<{ competitionId: string }>(
    'SELECT competition_id AS "competitionId" FROM categories WHERE id = $1',
    [id],
  );
  return row ?? null;
}

export async function loadCategoryForEdit(tx: Tx, id: string) {
  const {
    rows: [row],
  } = await tx.query<
    CategoryRow & { competition_id: string; updated_at: Date; competition_updated_at: Date }
  >(
    `SELECT c.id, c.entry_type, c.code, c.name_fi, c.name_en, c.min_age, c.max_age, c.gender,
            c.max_entries, c.registered_count, c.competition_id, c.updated_at,
            p.updated_at AS competition_updated_at
       FROM categories c JOIN competitions p ON p.id = c.competition_id WHERE c.id = $1`,
    [id],
  );
  if (!row) return null;
  const { rows: weights } = await tx.query<WeightClassRow>(
    "SELECT category_id, label FROM category_weight_classes WHERE category_id = $1 ORDER BY position",
    [id],
  );
  return {
    ...categoryItem(row, weights),
    name: { fi: row.name_fi, en: row.name_en },
    competitionId: row.competition_id,
    updatedAt: row.updated_at,
    competitionUpdatedAt: row.competition_updated_at,
  };
}

export async function categoryCodeTaken(
  tx: Tx,
  competitionId: string,
  category: CategoryFields,
  id: string,
) {
  const { rows } = await tx.query(
    "SELECT id FROM categories WHERE competition_id = $1 AND entry_type = $2 AND code = $3 AND id <> $4",
    [competitionId, category.entryType, category.code, id],
  );
  return rows.length !== 0;
}

export async function insertCategory(
  tx: Tx,
  competitionId: string,
  id: string,
  category: CategoryFields,
  now: Date,
) {
  await tx.query(
    `INSERT INTO categories
       (id, competition_id, entry_type, code, name_fi, name_en, min_age, max_age, gender,
        max_entries, position, created_at, updated_at)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE(MAX(position), 0) + 1, $11, $11
         FROM categories WHERE competition_id = $2`,
    [
      id,
      competitionId,
      category.entryType,
      category.code,
      category.name.fi,
      category.name.en,
      category.minAge,
      category.maxAge,
      category.gender,
      category.maxEntries,
      now,
    ],
  );
}

export async function updateCategoryRow(
  tx: Tx,
  id: string,
  category: CategoryFields,
  updatedAt: Date,
) {
  await tx.query(
    `UPDATE categories SET code = $2, name_fi = $3, name_en = $4, min_age = $5, max_age = $6,
      gender = $7, max_entries = $8, updated_at = $9 WHERE id = $1`,
    [
      id,
      category.code,
      category.name.fi,
      category.name.en,
      category.minAge,
      category.maxAge,
      category.gender,
      category.maxEntries,
      updatedAt,
    ],
  );
}

export async function categoryHasEntries(tx: Tx, id: string, removedWeights?: string[]) {
  const { rows } = removedWeights
    ? await tx.query(
        "SELECT id FROM entries WHERE category_id = $1 AND weight_class = ANY($2::text[]) LIMIT 1",
        [id, removedWeights],
      )
    : await tx.query("SELECT id FROM entries WHERE category_id = $1 LIMIT 1", [id]);
  return rows.length !== 0;
}

export async function replaceWeights(tx: Tx, id: string, labels: string[], nextId: () => string) {
  await tx.query("DELETE FROM category_weight_classes WHERE category_id = $1", [id]);
  if (labels.length) {
    await insertRows(
      tx,
      "INSERT INTO category_weight_classes (id, category_id, position, label)",
      labels.map((label, index) => [nextId(), id, index + 1, label]),
    );
  }
}

export async function deleteCategoryRows(tx: Tx, id: string) {
  await tx.query("DELETE FROM category_weight_classes WHERE category_id = $1", [id]);
  await tx.query("DELETE FROM categories WHERE id = $1", [id]);
}

export async function categoryOrder(tx: Tx, competitionId: string) {
  const { rows } = await tx.query<{ id: string; position: number }>(
    "SELECT id, position FROM categories WHERE competition_id = $1 ORDER BY position, id",
    [competitionId],
  );
  return rows;
}

export async function saveCategoryOrder(tx: Tx, order: { id: string; position: number }[]) {
  if (!order.length) return;
  const values: unknown[] = [];
  const tuples = order.map(({ id, position }) => {
    const n = values.push(id, position);
    return `($${String(n - 1)}::uuid, $${String(n)}::integer)`;
  });
  await tx.query(
    `UPDATE categories AS c SET position = incoming.position
       FROM (VALUES ${tuples.join(", ")}) AS incoming (id, position)
      WHERE c.id = incoming.id`,
    values,
  );
}
