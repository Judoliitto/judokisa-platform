// What the nightly `family` job does to own-login invitations: it invites a person who has turned
// 18 (features/delegations.md BR-ID-043) and ends overdue invitations (identity-accounts.md
// BR-ID-019). The link is made when the message is sent, so no token exists here.
import { uuidv7Generator, type Tx } from "@judokisa/db";
import type { Database, Services } from "../route.ts";
import {
  emailInUse,
  endClaimInvitation,
  insertClaimInvitation,
  invitationState,
  loadClaimInvitation,
  type ClaimInvitation,
} from "./claim-invitation-repository.ts";
import { auditInvitation } from "./claim-invitations.ts";

/** The job in the audit log: nobody acted. */
const actor = (via: string) => ({ accountId: null, via });

/**
 * The person's own recorded address, if they may be invited at it. Never one that belongs to an
 * account, which covers every former guardian's (BR-ID-043) and everybody else's (BR-ID-018):
 * whoever opens the link gets the adult's account.
 */
async function ownAddress(tx: Tx, personId: string): Promise<string | null> {
  const { rows } = await tx.query<{ email: string | null }>(
    `SELECT email FROM persons p
      WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.person_id = p.id)`,
    [personId],
  );
  const email = rows[0]?.email;
  return email && !(await emailInUse(tx, email)) ? email : null;
}

/**
 * Call after the person's guardian links have ended, in the same transaction. An invitation that
 * a guardian made stopped working with the links, so it is ended also when no new one is made.
 */
export async function inviteAt18(
  tx: Tx,
  { notifications }: Pick<Services, "notifications">,
  { personId, via }: { readonly personId: string; readonly via: string },
  now: Date,
): Promise<void> {
  const email = await ownAddress(tx, personId);
  const earlier = await loadClaimInvitation(tx, { pendingFor: personId });
  if (earlier && (email !== null || (await invitationState(tx, earlier, now)) !== "usable")) {
    const status = earlier.expiresAt.getTime() <= now.getTime() ? "expired" : "revoked";
    await endClaimInvitation(tx, earlier, { status }, now);
    await auditInvitation(tx, `claim_invitation_${status}`, earlier, actor(via), now);
  }
  if (email === null) return;

  const nextId = uuidv7Generator({ now: () => now });
  const invitation = {
    id: nextId(),
    tokenId: nextId(),
    personId,
    kind: "turned_18",
    email,
    invitedByAccountId: null,
  } as const;
  await insertClaimInvitation(tx, invitation, now);
  await auditInvitation(tx, "claim_invitation_created", invitation, actor(via), now);
  await notifications.notify(tx, { id: "invitedToClaim", invitationId: invitation.id });
}

export async function findOverdueInvitations(db: Database, now: Date): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT v.id FROM claim_invitations v JOIN action_tokens t ON t.id = v.token_id
      WHERE v.status = 'pending' AND t.expires_at <= $1 ORDER BY v.id`,
    [now],
  );
  return rows.map(({ id }) => id);
}

export async function lockOverdueInvitations(
  tx: Tx,
  ids: readonly string[],
  now: Date,
): Promise<ClaimInvitation[]> {
  const due: ClaimInvitation[] = [];
  for (const id of ids) {
    const invitation = await loadClaimInvitation(tx, { id });
    if (invitation?.status !== "pending" || invitation.expiresAt.getTime() > now.getTime())
      continue;
    // Both rows: sending the message changes only the token, and starts the 14 days again.
    await tx.query("SELECT id FROM claim_invitations WHERE id = $1 FOR UPDATE", [id]);
    await tx.query("SELECT id FROM action_tokens WHERE id = $1 FOR UPDATE", [invitation.tokenId]);
    due.push(invitation);
  }
  return due;
}

export async function endOverdueInvitation(
  tx: Tx,
  invitation: ClaimInvitation,
  via: string,
  now: Date,
): Promise<void> {
  await endClaimInvitation(tx, invitation, { status: "expired" }, now);
  await auditInvitation(tx, "claim_invitation_expired", invitation, actor(via), now);
}
