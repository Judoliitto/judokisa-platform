// The pending own-login invitations that still work, for the family lists
// (features/identity-accounts.md BR-ID-018, BR-ID-019).
import type { Tx } from "@judokisa/db";
import {
  invitationState,
  loadPendingClaimInvitations,
} from "../accounts/claim-invitation-repository.ts";

export interface PendingInvitation {
  readonly id: string;
  readonly personId: string;
  readonly email: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

/** By person ID. One that its own link would refuse is left out (Q138, working assumption). */
export async function loadPendingInvitations(
  db: Tx,
  personIds: readonly string[],
  now: Date,
): Promise<Map<string, PendingInvitation>> {
  const working = new Map<string, PendingInvitation>();
  for (const invitation of await loadPendingClaimInvitations(db, personIds)) {
    const { id, personId, email, createdAt, expiresAt } = invitation;
    if (email !== null && (await invitationState(db, invitation, now)) === "usable")
      working.set(personId, { id, personId, email, createdAt, expiresAt });
  }
  return working;
}
