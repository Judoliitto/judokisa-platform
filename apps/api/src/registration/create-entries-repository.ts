// The queries of createEntries (create-entries.ts). All run in its write transaction.
import type { Tx } from "@judokisa/db";
import { appendAudits } from "../audit.ts";
import { insertRows } from "../competitions/creation-repository.ts";
import type { RegisteredVia } from "./access.ts";
import type { NewEntry } from "./create-entries-input.ts";

/** An entry to write, after every check. */
export interface AcceptedEntry extends NewEntry {
  readonly id: string;
  readonly status: "registered" | "waitlisted";
  readonly via: RegisteredVia;
  readonly judoGrade: string | null;
}

export async function loadPersonFacts(tx: Tx, personIds: readonly string[]) {
  const { rows } = await tx.query<{
    id: string;
    dateOfBirth: string | null;
    gender: string;
    judoGrade: string | null;
  }>(
    `SELECT id, date_of_birth::text AS "dateOfBirth", COALESCE(gender, 'unspecified') AS gender,
            judo_grade AS "judoGrade"
       FROM persons WHERE id = ANY($1::uuid[])`,
    [personIds],
  );
  return new Map(rows.map((row) => [row.id, row]));
}

/** How many entries are on the competition's waiting list (BR-REG-015). */
export async function countWaitlisted(tx: Tx, competitionId: string): Promise<number> {
  const { rows } = await tx.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM entries WHERE competition_id = $1 AND status = 'waitlisted'",
    [competitionId],
  );
  return rows[0]?.count ?? 0;
}

/**
 * Updates the cached counts. The competition's row is written also when every entry is
 * waitlisted: of two simultaneous requests one then conflicts and is retried, so it sees the
 * other's entries (BR-REG-010, BR-REG-014). The versions (`updated_at`) stay: an entry is no
 * edit of the competition or the category.
 */
export async function addToCounts(
  tx: Tx,
  competitionId: string,
  entries: readonly AcceptedEntry[],
): Promise<void> {
  const registered = entries.filter(({ status }) => status === "registered");
  await tx.query("UPDATE competitions SET registered_count = registered_count + $2 WHERE id = $1", [
    competitionId,
    registered.length,
  ]);
  const byCategory = [...Map.groupBy(registered, ({ categoryId }) => categoryId)];
  if (!byCategory.length) return;
  const values = byCategory.flatMap(([categoryId, added]) => [categoryId, added.length]);
  const tuples = byCategory.map(
    (_, index) => `($${String(index * 2 + 1)}::uuid, $${String(index * 2 + 2)}::integer)`,
  );
  await tx.query(
    `UPDATE categories AS c SET registered_count = c.registered_count + added.count
       FROM (VALUES ${tuples.join(", ")}) AS added (id, count)
      WHERE c.id = added.id`,
    values,
  );
}

/** Writes the entries with their participants, extra values and audit entries. */
export async function insertEntries(
  tx: Tx,
  entries: readonly AcceptedEntry[],
  context: {
    readonly competitionId: string;
    readonly accountId: string;
    /** The definition ID of each extra field, by its key. */
    readonly fieldIds: ReadonlyMap<string, string>;
    readonly nextId: () => string;
    readonly now: Date;
  },
): Promise<void> {
  const { competitionId, accountId, fieldIds, nextId, now } = context;
  await insertRows(
    tx,
    `INSERT INTO entries
       (id, competition_id, category_id, weight_class, status, club_id, waitlisted_at,
        contact_email, contact_phone, registered_by_account_id, registered_via, created_at,
        updated_at)`,
    entries.map((entry) => [
      entry.id,
      competitionId,
      entry.categoryId,
      entry.weightClass,
      entry.status,
      entry.clubId,
      entry.status === "waitlisted" ? now : null,
      entry.contactEmail,
      entry.contactPhone,
      accountId,
      entry.via,
      now,
      now,
    ]),
  );
  await insertRows(
    tx,
    `INSERT INTO entry_participants
       (id, entry_id, person_id, position, club_id_snapshot, grade_snapshot, created_at, updated_at)`,
    entries.map(({ id, personId, clubId, judoGrade }) => [
      nextId(),
      id,
      personId,
      1,
      clubId,
      judoGrade,
      now,
      now,
    ]),
  );
  const extraValues = entries.flatMap(({ id, extraValues }) =>
    extraValues
      // Blank text is no value (Q118).
      .filter(({ value }) => typeof value !== "string" || value.trim() !== "")
      .map(({ key, value }) => [nextId(), id, fieldIds.get(key), String(value), now, now]),
  );
  if (extraValues.length)
    await insertRows(
      tx,
      `INSERT INTO entry_extra_values
         (id, entry_id, extra_field_definition_id, value, created_at, updated_at)`,
      extraValues,
    );
  // IDs and codes only: no contact details or extra values.
  await appendAudits(
    tx,
    entries.map(({ id, personId, categoryId, weightClass, status, clubId, via }) => ({
      occurredAt: now,
      actorAccountId: accountId,
      ...(via === "self" ? {} : { onBehalfOfPersonId: personId }),
      via,
      action: "entry_created",
      entityType: "entry",
      entityId: id,
      before: null,
      after: { competitionId, personId, categoryId, weightClass, status, clubId },
    })),
  );
}
