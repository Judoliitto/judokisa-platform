// What "Add child" reads and saves (features/delegations.md BR-ID-031, BR-ID-032, BR-ID-051).
import type { AccountPrincipal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { loadDelegation, type StoredDelegation } from "./delegation-repository.ts";
import type { NewChild } from "./new-child-input.ts";

interface NewLink {
  readonly principal: AccountPrincipal;
  readonly child: NewChild;
  readonly nextId: () => string;
  readonly now: Date;
}

/** The one guardian link or request between the two that is not stored as ended. */
export async function loadOpenGuardianLink(
  tx: Tx,
  guardianId: string,
  childId: string,
  today: string,
): Promise<StoredDelegation | null> {
  const { rows } = await tx.query<{ id: string }>(
    `SELECT id FROM delegations
      WHERE delegate_person_id = $1 AND subject_person_id = $2 AND type = 'guardian'
        AND status IN ('requested', 'active')`,
    [guardianId, childId],
  );
  return rows[0] ? loadDelegation(tx, rows[0].id, today) : null;
}

/** The new child, the caller's active link, and a requested membership when a club was chosen. */
export async function insertChild(tx: Tx, { principal, child, nextId, now }: NewLink) {
  const childId = nextId();
  await tx.query(
    `INSERT INTO persons (id, first_name, last_name, date_of_birth, gender, created_via, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'guardian', $6)`,
    [childId, child.firstName, child.lastName, child.dateOfBirth, child.gender, now],
  );
  const delegationId = nextId();
  await tx.query(
    `INSERT INTO delegations
       (id, subject_person_id, delegate_person_id, type, status, requested_by_account_id,
        requested_at, verification_method, approved_at, valid_until, created_at, updated_at)
     VALUES ($1, $2, $3, 'guardian', 'active', $4, $5, 'created_person', $5,
             ($6::date + interval '18 years')::date, $5, $5)`,
    [delegationId, childId, principal.personId, principal.accountId, now, child.dateOfBirth],
  );
  if (child.clubId !== null)
    await tx.query(
      `INSERT INTO club_memberships
         (id, person_id, club_id, representative, status, requested_by_account_id,
          started_by_side, created_at, updated_at)
       VALUES ($1, $2, $3, false, 'requested', $4, 'person', $5, $5)`,
      [nextId(), childId, child.clubId, principal.accountId, now],
    );
  return { childId, delegationId };
}

/** A request with what the requester typed, so that their list needs nothing of the matched person. */
export async function insertGuardianRequest(
  tx: Tx,
  { principal, child, nextId, now }: NewLink,
  childId: string,
): Promise<string> {
  const id = nextId();
  await tx.query(
    `INSERT INTO delegations
       (id, subject_person_id, delegate_person_id, type, status, requested_by_account_id,
        requested_at, requested_first_name, requested_last_name, created_at, updated_at)
     VALUES ($1, $2, $3, 'guardian', 'requested', $4, $5, $6, $7, $5, $5)`,
    [id, childId, principal.personId, principal.accountId, now, child.firstName, child.lastName],
  );
  return id;
}
