// Test rows of `delegations`, complete enough for the constraints of the table in every status.
import type { Tx } from "@judokisa/db";

export const DELEGATION_STATUSES = [
  "requested",
  "active",
  "rejected",
  "revoked",
  "expired",
] as const;
export type DelegationStatus = (typeof DELEGATION_STATUSES)[number];

const TIME = "2026-11-20T10:00:00Z";
const stateOf = (status: DelegationStatus) => {
  const ended = status !== "requested" && status !== "active";
  return {
    status,
    verification: status === "requested" || status === "rejected" ? null : "administrator",
    endedAt: ended ? TIME : null,
    endReason: ended
      ? { rejected: "rejected", revoked: "revoked", expired: "turned_18" }[status]
      : null,
  };
};

export async function insertDelegation(
  db: Tx,
  id: string,
  delegateId: string,
  subjectId: string,
  {
    type = "guardian",
    status = "active",
  }: { type?: "guardian" | "coach" | "trusted_helper"; status?: DelegationStatus } = {},
) {
  const { verification, endedAt, endReason } = stateOf(status);
  await db.query(
    `INSERT INTO delegations (id, delegate_person_id, subject_person_id, type, status,
       requested_by_account_id, requested_at, verification_method, approved_at, ended_at,
       end_reason, created_at, updated_at)
     SELECT $1, $2, $3, $4, $5, a.id, $6, $7::text,
            CASE WHEN $7::text IS NULL THEN NULL ELSE $6::timestamptz END, $8, $9, $6, $6
       FROM accounts a WHERE a.person_id = $2`,
    [id, delegateId, subjectId, type, status, TIME, verification, endedAt, endReason],
  );
}

/** Puts every delegation about the person in the status. */
export async function setDelegationStatus(db: Tx, subjectId: string, status: DelegationStatus) {
  const { verification, endedAt, endReason } = stateOf(status);
  const { rowCount } = await db.query(
    `UPDATE delegations SET status = $2, verification_method = $3, ended_at = $4, end_reason = $5,
            requested_first_name = NULL, requested_last_name = NULL
      WHERE subject_person_id = $1`,
    [subjectId, status, verification, endedAt, endReason],
  );
  if (!rowCount) throw new Error("No delegation to change");
}
