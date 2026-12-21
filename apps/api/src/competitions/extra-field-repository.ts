import type { Tx } from "@judokisa/db";
import type { ExtraField } from "./category-input.ts";

import { insertRows } from "./creation-repository.ts";

type FieldOptions = NonNullable<ExtraField["options"]>;

export async function loadExtraFieldRows(tx: Tx, id: string) {
  const { rows } = await tx.query<{
    id: string;
    key: string;
    label_fi: string;
    label_en: string | null;
    type: string;
    options: string | null;
    required: boolean;
    position: number;
    has_values: boolean;
  }>(
    `SELECT f.id, f.key, f.label_fi, f.label_en, f.type, f.options, f.required, f.position,
            EXISTS (SELECT 1 FROM entry_extra_values v WHERE v.extra_field_definition_id = f.id) AS has_values
       FROM extra_field_definitions f WHERE f.competition_id = $1 ORDER BY f.position, f.id`,
    [id],
  );
  return rows.map(
    ({ id, key, label_fi, label_en, type, options, required, position, has_values }) => ({
      id,
      position,
      hasValues: has_values,
      field: {
        key,
        label: { fi: label_fi, en: label_en },
        type,
        required,
        ...(options === null ? {} : { options: JSON.parse(options) as FieldOptions }),
      } satisfies ExtraField,
    }),
  );
}

export async function removedOptionsHaveValues(
  tx: Tx,
  removals: { id: string; options: string[] }[],
) {
  if (!removals.length) return false;
  const values: unknown[] = [];
  const tuples = removals.map(({ id, options }) => {
    const n = values.push(id, options);
    return `($${String(n - 1)}::uuid, $${String(n)}::text[])`;
  });
  const result = await tx.query(
    `SELECT v.id FROM entry_extra_values AS v
       JOIN (VALUES ${tuples.join(", ")}) AS removed (id, options)
         ON v.extra_field_definition_id = removed.id AND v.value = ANY(removed.options)
       LIMIT 1`,
    values,
  );
  return result.rows.length !== 0;
}

export async function saveExtraFieldRows(
  tx: Tx,
  competitionId: string,
  fields: { id: string; field: ExtraField; position: number; isNew: boolean }[],
  removed: string[],
  now: Date,
) {
  if (removed.length)
    await tx.query("DELETE FROM extra_field_definitions WHERE id = ANY($1::uuid[])", [removed]);
  const additions = fields.filter(({ isNew }) => isNew);
  if (additions.length)
    await insertRows(
      tx,
      `INSERT INTO extra_field_definitions
         (id, competition_id, key, label_fi, label_en, type, options, required, position, created_at, updated_at)`,
      additions.map(({ id, field, position }) => [
        id,
        competitionId,
        field.key,
        field.label.fi,
        field.label.en,
        field.type,
        field.options ? JSON.stringify(field.options) : null,
        field.required,
        position,
        now,
        now,
      ]),
    );

  const updates = fields.filter(({ isNew }) => !isNew);
  if (!updates.length) return;
  const values: unknown[] = [now];
  const tuples = updates.map(({ id, field, position }) => {
    const n = values.push(
      id,
      field.label.fi,
      field.label.en,
      field.type,
      field.options ? JSON.stringify(field.options) : null,
      field.required,
      position,
    );
    return `($${String(n - 6)}::uuid, $${String(n - 5)}::text, $${String(n - 4)}::text,
             $${String(n - 3)}::text, $${String(n - 2)}::text, $${String(n - 1)}::boolean, $${String(n)}::integer)`;
  });
  await tx.query(
    `UPDATE extra_field_definitions AS f
        SET label_fi = incoming.fi, label_en = incoming.en, type = incoming.type,
            options = incoming.options, required = incoming.required,
            position = incoming.position, updated_at = $1
       FROM (VALUES ${tuples.join(", ")}) AS incoming (id, fi, en, type, options, required, position)
      WHERE f.id = incoming.id`,
    values,
  );
}
