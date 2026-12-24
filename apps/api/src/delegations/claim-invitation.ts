// The pending own-login invitations that still work, for the family lists
// (features/identity-accounts.md BR-ID-018, BR-ID-019).
import type { Tx } from "@judokisa/db";
import { finnishToday } from "../principal.ts";
import { isEffectiveGuardian } from "./effective.ts";

export type PendingInvitation = {
  readonly id: string;
  readonly personId: string;
  readonly email: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
};

type InvitationRow = PendingInvitation & {
  readonly inviterPersonId: string | null;
  readonly administrator: boolean;
};

/**
 * By person ID. An expired invitation is left out, and so is one whose inviter is no longer the
 * person's guardian or an Administrator: it has stopped working (Q138, working assumption).
 */
export async function loadPendingInvitations(
  db: Tx,
  personIds: readonly string[],
  now: Date,
): Promise<Map<string, PendingInvitation>> {
  const { rows } = await db.query<InvitationRow>(
    `SELECT i.id, i.person_id AS "personId", i.email, i.created_at AS "createdAt",
            t.expires_at AS "expiresAt", a.person_id AS "inviterPersonId",
            EXISTS (SELECT 1 FROM federation_roles r
                     WHERE r.account_id = a.id AND r.role = 'administrator') AS administrator
       FROM claim_invitations i
       JOIN action_tokens t ON t.id = i.token_id
       LEFT JOIN accounts a ON a.id = i.invited_by_account_id
      WHERE i.person_id = ANY($1::uuid[]) AND i.status = 'pending'
        AND t.expires_at > $2 AND t.revoked_at IS NULL`,
    [personIds, now],
  );
  const working = new Map<string, PendingInvitation>();
  for (const { inviterPersonId, administrator, ...invitation } of rows) {
    // No inviter: the federation invited.
    const works =
      inviterPersonId === null ||
      administrator ||
      (await isEffectiveGuardian(db, inviterPersonId, invitation.personId, finnishToday(now)));
    if (works) working.set(invitation.personId, invitation);
  }
  return working;
}
