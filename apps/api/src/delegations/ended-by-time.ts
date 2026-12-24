// Guardian links and requests that time has ended (features/delegations.md BR-ID-035, BR-ID-041),
// for the nightly `family` job. Access ended without it: these find what is still stored as open.
// The age is the shared rule of effective.ts, and coach links are never touched (BR-ID-042).
// Each lock is taken by the primary key alone, as Aurora DSQL needs it.
import type { Tx } from "@judokisa/db";
import { nextUpdatedAt } from "../competitions/version.ts";
import { finnishToday } from "../principal.ts";
import type { Database } from "../route.ts";
import { openStatus } from "./decide-delegation.ts";
import { endDelegation, loadDelegation, type StoredDelegation } from "./delegation-repository.ts";
import { isMinor } from "./effective.ts";
import { openGuardianRequest, openRequestsMadeAfter } from "./open-requests.ts";

const idsOf = (rows: readonly { id: string }[]) => rows.map(({ id }) => id);

/** A corrected date of birth changes this row, so it can't be saved between check and change. */
const lockPersons = (tx: Tx, ids: readonly string[]) =>
  tx.query("SELECT id FROM persons WHERE id = ANY($1::uuid[]) FOR UPDATE", [ids]);

const linkPastBirthday = `d.type = 'guardian' AND d.status = 'active' AND NOT ${isMinor("c", "$1")}`;

/** The persons who are 18 and still have a guardian link stored as active. */
export async function findPersonsWithLinksToEnd(db: Database, now: Date): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT DISTINCT c.id FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE ${linkPastBirthday} ORDER BY c.id`,
    [finnishToday(now)],
  );
  return idsOf(rows);
}

export interface LinkToEnd extends Record<string, unknown> {
  readonly id: string;
  readonly personId: string;
  readonly updatedAt: Date;
}

/** All the links of these persons that are still to be ended. */
export async function lockLinksToEnd(tx: Tx, personIds: readonly string[], now: Date) {
  await lockPersons(tx, personIds);
  const due = await tx.query<{ id: string }>(
    `SELECT d.id FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE d.subject_person_id = ANY($2::uuid[]) AND ${linkPastBirthday}`,
    [finnishToday(now), personIds],
  );
  const { rows } = await tx.query<LinkToEnd>(
    `SELECT id, subject_person_id AS "personId", updated_at AS "updatedAt" FROM delegations
      WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
    [idsOf(due.rows)],
  );
  return rows;
}

/** What is stored of a link's end at 18, in the row and in the audit entry. */
export const endedAt18 = { status: "expired", endReason: "turned_18" } as const;

export async function endLinksAt18(tx: Tx, links: readonly LinkToEnd[], now: Date) {
  for (const { id, updatedAt } of links)
    await endDelegation(tx, {
      id,
      ...endedAt18,
      endedByAccountId: null,
      now,
      updatedAt: nextUpdatedAt(updatedAt, now),
    });
}

/** The guardian requests that nobody can decide any more: 30 days old, or the child is 18. */
export async function findRequestsToEnd(db: Database, now: Date): Promise<string[]> {
  const open = openGuardianRequest({ link: "d", subject: "c", today: "$1", notBefore: "$2" });
  const { rows } = await db.query<{ id: string }>(
    `SELECT d.id FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE d.type = 'guardian' AND d.status = 'requested' AND NOT ${open} ORDER BY d.id`,
    [finnishToday(now), openRequestsMadeAfter(now)],
  );
  return idsOf(rows);
}

export async function lockRequestsToEnd(
  tx: Tx,
  ids: readonly string[],
  now: Date,
): Promise<StoredDelegation[]> {
  const due: StoredDelegation[] = [];
  for (const id of ids) {
    const stored = await loadDelegation(tx, id, finnishToday(now));
    if (stored?.type !== "guardian" || stored.status !== "requested" || openStatus(stored, now))
      continue;
    // A change since the read above makes either lock fail, and the transaction runs again.
    await lockPersons(tx, [stored.subjectPersonId]);
    await tx.query("SELECT id FROM delegations WHERE id = $1 FOR UPDATE", [id]);
    due.push(stored);
  }
  return due;
}

const NAMES_KEPT_MS = 30 * 24 * 60 * 60 * 1000;
const namesKeptSince = (now: Date) => new Date(now.getTime() - NAMES_KEPT_MS);
/** Q137: rejected or expired 30 days ago. $1 is that time. */
const hasOldNames = `status = 'rejected' AND ended_at <= $1
  AND (requested_first_name IS NOT NULL OR requested_last_name IS NOT NULL)`;

/** The requests whose typed names have been kept long enough. */
export async function findTypedNamesToClear(db: Database, now: Date): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM delegations WHERE ${hasOldNames} ORDER BY id`,
    [namesKeptSince(now)],
  );
  return idsOf(rows);
}

export async function lockTypedNamesToClear(tx: Tx, ids: readonly string[], now: Date) {
  const { rows } = await tx.query<{ id: string }>(
    `SELECT id FROM delegations
      WHERE id = ANY($2::uuid[]) AND ${hasOldNames} ORDER BY id FOR UPDATE`,
    [namesKeptSince(now), ids],
  );
  return rows;
}

export async function clearTypedNames(tx: Tx, rows: readonly { id: string }[], now: Date) {
  await tx.query(
    `UPDATE delegations
        SET requested_first_name = NULL, requested_last_name = NULL, updated_at = $2
      WHERE id = ANY($1::uuid[])`,
    [idsOf(rows), now],
  );
}
