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
  const { competitionId, accountId, nextId, now } = context;
  // Sent together and run in this order, the entries first.
  await Promise.all([
    insertRows(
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
    ),
    insertRows(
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
    ),
    insertExtraValues(tx, entries, context),
    // IDs and codes only: no contact details or extra values.
    appendAudits(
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
    ),
  ]);
}

export async function insertExtraValues(
  tx: Tx,
  entries: readonly Pick<AcceptedEntry, "id" | "extraValues">[],
  context: {
    /** The definition ID of each extra field, by its key. */
    readonly fieldIds: ReadonlyMap<string, string>;
    readonly nextId: () => string;
    readonly now: Date;
  },
): Promise<void> {
  const { fieldIds, nextId, now } = context;
  const rows = entries.flatMap(({ id, extraValues }) =>
    extraValues
      // Blank text is no value (Q118).
      .filter(({ value }) => typeof value !== "string" || value.trim() !== "")
      .map(({ key, value }) => [nextId(), id, fieldIds.get(key), String(value), now, now]),
  );
  if (rows.length)
    await insertRows(
      tx,
      `INSERT INTO entry_extra_values
         (id, entry_id, extra_field_definition_id, value, created_at, updated_at)`,
      rows,
    );
}
