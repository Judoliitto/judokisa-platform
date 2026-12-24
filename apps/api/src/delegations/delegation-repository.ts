// One stored link or request, and the changes of its status (domain-model.md §3, §10.3).
import type { ApprovalMethod, DelegationFacts } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { isMinor } from "./effective.ts";

export interface StoredDelegation extends DelegationFacts {
  readonly id: string;
  /** As stored. A request or a link can be over before a job has ended it. */
  readonly status: "requested" | "active" | "rejected" | "revoked" | "expired";
  readonly endReason: string | null;
  readonly requestedAt: Date;
  readonly updatedAt: Date;
  /** By the exact date of birth today. An unknown one counts as a minor. */
  readonly subjectIsMinor: boolean;
}

export async function loadDelegation(
  db: Tx,
  id: string,
  today: string,
): Promise<StoredDelegation | null> {
  const { rows } = await db.query<StoredDelegation & Record<string, unknown>>(
    `SELECT d.id, d.type, d.status, d.end_reason AS "endReason",
            d.subject_person_id AS "subjectPersonId", d.delegate_person_id AS "delegatePersonId",
            d.requested_by_account_id AS "requestedByAccountId",
            d.requested_at AS "requestedAt", d.updated_at AS "updatedAt",
            ${isMinor("c", "$2")} AS "subjectIsMinor"
       FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE d.id = $1`,
    [id, today],
  );
  return rows[0] ?? null;
}

/**
 * Locks the guardian link that gives someone the right to decide or invite. Without the lock, a decision
 * and the end of that link would change different rows, and both could be saved whichever came
 * first. With it, a decision that comes second conflicts and is made again without the link.
 */
export async function holdGuardianLink(tx: Tx, guardianId: string, childId: string): Promise<void> {
  const { rows } = await tx.query<{ id: string }>(
    `SELECT id FROM delegations
      WHERE delegate_person_id = $1 AND subject_person_id = $2 AND type = 'guardian'
        AND status = 'active'`,
    [guardianId, childId],
  );
  // By the primary key alone, as Aurora DSQL needs it.
  await tx.query("SELECT id FROM delegations WHERE id = $1 FOR UPDATE", [rows[0]?.id]);
}

/** The request becomes an active guardian link, and what the requester typed is cleared. */
export async function activateRequest(
  tx: Tx,
  change: {
    readonly id: string;
    readonly method: ApprovalMethod;
    readonly approvedByAccountId: string;
    readonly now: Date;
    readonly updatedAt: Date;
  },
): Promise<void> {
  await tx.query(
    `UPDATE delegations d
        SET status = 'active', verification_method = $2, approved_by_account_id = $3,
            approved_at = $4, updated_at = $5,
            valid_until = (SELECT (c.date_of_birth + interval '18 years')::date
                             FROM persons c WHERE c.id = d.subject_person_id),
            requested_first_name = NULL, requested_last_name = NULL
      WHERE d.id = $1`,
    [change.id, change.method, change.approvedByAccountId, change.now, change.updatedAt],
  );
}

/** Ends a link or a request. Only a rejected one keeps, for a time, what the requester typed. */
export async function endDelegation(
  tx: Tx,
  change: {
    readonly id: string;
    readonly status: "rejected" | "revoked" | "expired";
    readonly endReason: "rejected" | "request_expired" | "turned_18" | "revoked" | "stepped_down";
    /** Null when nobody ended it, but time. */
    readonly endedByAccountId: string | null;
    readonly now: Date;
    readonly updatedAt: Date;
  },
): Promise<void> {
  await tx.query(
    `UPDATE delegations
        SET status = $2, end_reason = $3, ended_by_account_id = $4, ended_at = $5, updated_at = $6,
            requested_first_name = CASE WHEN $2 = 'rejected' THEN requested_first_name END,
            requested_last_name = CASE WHEN $2 = 'rejected' THEN requested_last_name END
      WHERE id = $1`,
    [
      change.id,
      change.status,
      change.endReason,
      change.endedByAccountId,
      change.now,
      change.updatedAt,
    ],
  );
}
