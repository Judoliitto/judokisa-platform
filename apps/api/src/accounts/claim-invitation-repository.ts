// The rows of `claim_invitations` with their `action_tokens`, and whether an invitation still
// works. The notifications, the landing page and the redemption all take the answer from here.
import type { Tx } from "@judokisa/db";
import { holdGuardianLink } from "../delegations/delegation-repository.ts";
import { isEffectiveGuardian } from "../delegations/effective.ts";
import { belongsToFormerGuardian } from "../delegations/notices.ts";
import { ageOn, finnishToday } from "../principal.ts";
import { claimLink, claimLinkExpiry, claimTokenHash, newClaimToken } from "./claim-token.ts";

export type InvitationKind = "guardian_invite" | "admin_invite" | "turned_18";

export interface ClaimInvitation extends Record<string, unknown> {
  readonly id: string;
  readonly personId: string;
  readonly kind: InvitationKind;
  readonly status: "pending" | "accepted" | "expired" | "revoked";
  /** Null once the invitation has ended. */
  readonly email: string | null;
  readonly tokenId: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly tokenRevoked: boolean;
  /** The invited person's date of birth. */
  readonly birth: string | null;
  /** The invited person has an account. */
  readonly hasAccount: boolean;
  /** Null when there is no inviter or their account is not active. */
  readonly inviterAccountId: string | null;
  readonly inviterPersonId: string | null;
  readonly inviterIsAdministrator: boolean;
}

type Key =
  | { readonly id: string }
  | { readonly tokenHash: string }
  /** The person's pending invitation, overdue or not. */
  | { readonly pendingFor: string };

export async function loadClaimInvitation(db: Tx, key: Key): Promise<ClaimInvitation | undefined> {
  const [condition, value] =
    "id" in key
      ? ["v.id = $1", key.id]
      : "tokenHash" in key
        ? ["t.token_hash = $1", key.tokenHash]
        : ["v.pending_person_id = $1", key.pendingFor];
  return (await selectInvitations(db, condition, value))[0];
}

/** The pending invitations of these persons, overdue ones too: at most one each. */
export const loadPendingClaimInvitations = (db: Tx, personIds: readonly string[]) =>
  selectInvitations(db, "v.pending_person_id = ANY($1::uuid[])", personIds);

/** The condition is a constant of this file with the parameter $1, never input. */
async function selectInvitations(db: Tx, condition: string, value: unknown) {
  const { rows } = await db.query<ClaimInvitation>(
    `SELECT v.id, v.person_id AS "personId", v.kind, v.status, v.email, v.token_id AS "tokenId",
            v.created_at AS "createdAt", t.expires_at AS "expiresAt",
            t.revoked_at IS NOT NULL AS "tokenRevoked", p.date_of_birth::text AS birth,
            EXISTS (SELECT 1 FROM accounts o WHERE o.person_id = p.id) AS "hasAccount",
            a.id AS "inviterAccountId", a.person_id AS "inviterPersonId",
            EXISTS (SELECT 1 FROM federation_roles f
                     WHERE f.account_id = a.id AND f.role = 'administrator')
              AS "inviterIsAdministrator"
       FROM claim_invitations v
       JOIN persons p ON p.id = v.person_id
       JOIN action_tokens t ON t.id = v.token_id AND t.purpose = 'claim_invitation'
       LEFT JOIN accounts a ON a.id = v.invited_by_account_id AND a.status = 'active'
      WHERE ${condition}`,
    [value],
  );
  return rows;
}

/** Whether the one who invited could still do it today (Q138, BR-NTF-013). */
export async function inviterMay(db: Tx, invitation: ClaimInvitation, today: string) {
  const { kind, inviterPersonId, personId } = invitation;
  if (!inviterPersonId) return false;
  return kind === "admin_invite"
    ? invitation.inviterIsAdministrator
    : kind === "guardian_invite" && isEffectiveGuardian(db, inviterPersonId, personId, today);
}

/** The age at which the system itself invites, and never at a former guardian's address. */
const invitedAt18 = async (db: Tx, { personId, email, birth }: ClaimInvitation, today: string) =>
  (ageOn(birth, today) ?? 0) >= 18 &&
  email !== null &&
  !(await belongsToFormerGuardian(db, personId, email));

export type InvitationState = "usable" | "used" | "revoked" | "expired";

/**
 * Whether the invitation works now, and if not, why: the first that fits, as
 * `previewClaimInvitation` lists them. An invitation that was ended as expired stays expired.
 */
export async function invitationState(
  db: Tx,
  invitation: ClaimInvitation,
  now: Date,
): Promise<InvitationState> {
  const { status, kind, tokenRevoked, expiresAt } = invitation;
  if (status === "accepted") return "used";
  if (status === "revoked" || tokenRevoked) return "revoked";
  if (status === "expired") return "expired";
  const today = finnishToday(now);
  const stands = await (kind === "turned_18" ? invitedAt18 : inviterMay)(db, invitation, today);
  if (!stands) return "revoked";
  return expiresAt.getTime() <= now.getTime() ? "expired" : "usable";
}

/**
 * Locks what an invitation stands on: the inviter's guardian link and the person's date of birth,
 * or the Administrator role, and the inviter's active account. The invitation and these are
 * different rows, so without the locks both an invitation and the end of the inviter's right could
 * be saved. With them, a change since this transaction's snapshot raises a conflict, and the next
 * attempt decides without the right. A later change waits.
 *
 * Call it once the right has been read in the same transaction, and before any other change. The
 * order is the person, the link, the account, the role and then the invitation and its token. The
 * `family` job takes its locks in the same order, so neither can wait for the other in a circle.
 * Each lock is taken by the primary key alone, as Aurora DSQL needs it.
 */
export async function holdInviterRight(
  tx: Tx,
  { kind, personId }: Pick<ClaimInvitation, "kind" | "personId">,
  inviter: { readonly accountId: string; readonly personId: string } | null,
): Promise<void> {
  if (kind !== "admin_invite")
    await tx.query("SELECT id FROM persons WHERE id = $1 FOR UPDATE", [personId]);
  if (!inviter) return;
  if (kind === "guardian_invite") await holdGuardianLink(tx, inviter.personId, personId);
  await tx.query("SELECT id FROM accounts WHERE id = $1 FOR UPDATE", [inviter.accountId]);
  if (kind !== "admin_invite") return;
  const { rows } = await tx.query<{ id: string }>(
    "SELECT id FROM federation_roles WHERE account_id = $1 AND role = 'administrator'",
    [inviter.accountId],
  );
  await tx.query("SELECT id FROM federation_roles WHERE id = $1 FOR UPDATE", [rows[0]?.id]);
}

export interface NewInvitation {
  readonly id: string;
  readonly tokenId: string;
  readonly personId: string;
  readonly kind: InvitationKind;
  readonly email: string;
  /** Null when the system invites at 18. */
  readonly invitedByAccountId: string | null;
}

/** Saves the invitation without a token: there is none until its message is sent. */
export async function insertClaimInvitation(tx: Tx, invitation: NewInvitation, now: Date) {
  const { id, tokenId, personId, kind, email, invitedByAccountId } = invitation;
  await tx.query(
    `INSERT INTO action_tokens (id, purpose, subject_id, expires_at, created_at, updated_at)
     VALUES ($1, 'claim_invitation', $2, $3, $4, $4)`,
    [tokenId, id, claimLinkExpiry(now), now],
  );
  // Another invitation of the same person, saved at the same time, raises a conflict here. The
  // retry then finds and revokes it.
  const { rowCount } = await tx.query(
    `INSERT INTO claim_invitations
       (id, person_id, kind, email, invited_by_account_id, token_id, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $7)
     ON CONFLICT (pending_person_id) DO NOTHING`,
    [id, personId, kind, email, invitedByAccountId, tokenId, now],
  );
  if (rowCount !== 1) throw new Error("Claim invitation was not saved");
}

/**
 * Makes the secret link of a pending invitation, in the transaction that claims its message. An
 * earlier link stops working, and the 14 days start again. Every end of an invitation writes the
 * token's row too, so an end at the same moment conflicts with this.
 */
export async function makeClaimLink(
  tx: Tx,
  invitationId: string,
  siteUrl: string,
  now: Date,
): Promise<string> {
  const token = newClaimToken();
  const { rowCount } = await tx.query(
    `UPDATE action_tokens SET token_hash = $2, expires_at = $3, updated_at = $4
      WHERE id = (SELECT token_id FROM claim_invitations WHERE id = $1 AND status = 'pending')
        AND revoked_at IS NULL`,
    [invitationId, claimTokenHash(token), claimLinkExpiry(now), now],
  );
  if (rowCount !== 1) throw new Error("Claim invitation is not pending");
  return claimLink(siteUrl, token);
}

export type InvitationEnd =
  | { readonly status: "expired" | "revoked" }
  | { readonly status: "accepted"; readonly accountId: string };

/** Ends a pending invitation and erases its address. The hash stays, to tell why a link fails. */
export async function endClaimInvitation(
  tx: Tx,
  { id, tokenId }: Pick<ClaimInvitation, "id" | "tokenId">,
  end: InvitationEnd,
  now: Date,
) {
  const { rowCount } = await tx.query(
    `UPDATE claim_invitations
        SET status = $2, accepted_account_id = $3, email = NULL, updated_at = $4
      WHERE id = $1 AND status = 'pending'`,
    [id, end.status, end.status === "accepted" ? end.accountId : null, now],
  );
  if (rowCount !== 1) throw new Error("Claim invitation is not pending");
  await tx.query(
    `UPDATE action_tokens SET last_used_at = COALESCE($2, last_used_at),
            revoked_at = COALESCE($3, revoked_at), updated_at = $4
      WHERE id = $1`,
    [tokenId, end.status === "accepted" ? now : null, end.status === "revoked" ? now : null, now],
  );
}

/** Whether an account already has the address, ignoring case. */
export async function emailInUse(db: Tx, email: string): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM local_identities i JOIN accounts a ON a.local_subject = i.id
      WHERE lower(i.email) = lower($1) LIMIT 1`,
    [email],
  );
  return rows.length > 0;
}

/** The verified address of an identity-service user, or undefined if the user is gone. */
export async function identityEmail(db: Tx, subject: string): Promise<string | undefined> {
  const { rows } = await db.query<{ email: string }>(
    "SELECT email FROM local_identities WHERE id = $1",
    [subject],
  );
  return rows[0]?.email;
}

/** The two first names of the landing page. Only a guardian who invited is named. */
export async function invitationFirstNames(db: Tx, invitationId: string) {
  const { rows } = await db.query<{ personFirstName: string; inviterFirstName: string | null }>(
    `SELECT p.first_name AS "personFirstName", i.first_name AS "inviterFirstName"
       FROM claim_invitations v
       JOIN persons p ON p.id = v.person_id
       LEFT JOIN accounts a ON a.id = v.invited_by_account_id AND v.kind = 'guardian_invite'
       LEFT JOIN persons i ON i.id = a.person_id
      WHERE v.id = $1`,
    [invitationId],
  );
  return rows[0];
}
