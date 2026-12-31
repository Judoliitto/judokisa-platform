// Invitations to a person's own login (features/identity-accounts.md BR-ID-018, BR-ID-019,
// ADR-0012 §3). Each change decides everything again from what its transaction reads: the
// caller's rights, the inviter's rights and the invitation's state (hard rule 4).
import { createHash } from "node:crypto";
import { authorize, type AccountPrincipal } from "@judokisa/authz";
import { uuidv7Generator, type Tx } from "@judokisa/db";
import { appendAudit } from "../audit.ts";
import {
  previousCreation,
  rememberCreation,
  replayWindow,
} from "../competitions/creation-repository.ts";
import { loadPersonResource, reloadCaller } from "../persons/profile-repository.ts";
import { finnishToday } from "../principal.ts";
import type { FieldIssue } from "../problem.ts";
import type { Services } from "../route.ts";
import { validateVerificationCheck, type VerificationCheck } from "../verification-check.ts";
import {
  emailInUse,
  endClaimInvitation,
  holdInviterRight,
  identityEmail,
  insertClaimInvitation,
  invitationFirstNames,
  invitationState,
  loadClaimInvitation,
  type ClaimInvitation,
  type InvitationState,
} from "./claim-invitation-repository.ts";
import { claimTokenHash } from "./claim-token.ts";
import { insertAccountRow } from "./signup.ts";

/** `created_by` of the account made from each kind (identity-accounts.md section 3). */
const createdBy = {
  guardian_invite: "guardian",
  admin_invite: "administrator",
  turned_18: "claim_invitation",
} as const satisfies Record<ClaimInvitation["kind"], string>;

type Deps = Pick<Services, "transactions" | "clock" | "notifications">;

export interface PendingInvitationView {
  readonly id: string;
  readonly email: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export type InviteResult =
  | { readonly outcome: "created"; readonly invitation: PendingInvitationView }
  | { readonly outcome: "validation_failed"; readonly errors: readonly FieldIssue[] }
  | {
      readonly outcome:
        | "unauthenticated"
        | "not_found"
        | "forbidden"
        | "idempotency_key_reused"
        | "invitation_not_pending"
        | "person_has_account"
        | "email_in_use";
    };

/** Whether the caller may invite this person to their own login, and revoke it, now. */
async function mayInvite(tx: Tx, principal: AccountPrincipal, personId: string, today: string) {
  const caller = await reloadCaller(tx, principal, personId, today);
  const resource = await loadPersonResource(tx, caller, personId);
  if (!resource) return { may: false, sees: false, via: null } as const;
  return {
    may: authorize(caller, "claim_invitation.create", resource).allowed,
    sees: authorize(caller, "person.view", resource).allowed,
    via: caller.guardianFor?.includes(personId) ? "guardian" : "administrator",
  } as const;
}

export function auditInvitation(
  tx: Tx,
  action:
    | "claim_invitation_created"
    | "claim_invitation_revoked"
    | "claim_invitation_expired"
    | "claim_invitation_accepted",
  { id, personId, kind }: Pick<ClaimInvitation, "id" | "personId" | "kind">,
  /** No account when a job made the change. */
  actor: { readonly accountId: string | null; readonly via: string },
  now: Date,
  verification?: VerificationCheck,
) {
  const after = {
    claim_invitation_created: "pending",
    claim_invitation_revoked: "revoked",
    claim_invitation_expired: "expired",
    claim_invitation_accepted: "accepted",
  }[action];
  return appendAudit(tx, {
    occurredAt: now,
    actorAccountId: actor.accountId,
    ...(actor.via === "self" || actor.accountId === null ? {} : { onBehalfOfPersonId: personId }),
    via: actor.via,
    action,
    entityType: "claim_invitation",
    entityId: id,
    before: after === "pending" ? null : { status: "pending" },
    after: { status: after, personId, kind, ...verification },
  });
}

function view({ id, email, createdAt, expiresAt }: ClaimInvitation): PendingInvitationView {
  if (email === null) throw new Error("Claim invitation is not pending");
  return { id, email, createdAt: createdAt.toISOString(), expiresAt: expiresAt.toISOString() };
}

export function createClaimInvitation(
  { transactions, clock, notifications }: Deps,
  request: {
    readonly principal: AccountPrincipal;
    readonly personId: string;
    readonly email: string;
    readonly idempotencyKey: string;
    readonly verification: Readonly<Record<string, unknown>>;
  },
): Promise<InviteResult> {
  const { principal, personId, email } = request;
  const key = {
    actorAccountId: principal.accountId,
    operation: "claim_invitation.create",
    key: request.idempotencyKey,
  } as const;
  const nextId = uuidv7Generator(clock);
  return transactions.write("claim_invitation.create", async (tx): Promise<InviteResult> => {
    const now = clock.now();
    const { may, sees, via } = await mayInvite(tx, principal, personId, finnishToday(now));
    if (!may) return { outcome: sees ? "forbidden" : "not_found" };

    const checked = validateVerificationCheck(request.verification, via === "administrator");
    if (!checked.ok) return { outcome: "validation_failed", errors: checked.errors };
    // Neither the address nor the note belongs in the idempotency record.
    const requestHash = createHash("sha256")
      .update(JSON.stringify(checked.value ? [personId, email, checked.value] : [personId, email]))
      .digest("hex");
    const previous = await previousCreation(tx, key);
    if (previous && now.getTime() - previous.updated_at.getTime() < replayWindow) {
      if (previous.request_body !== requestHash) return { outcome: "idempotency_key_reused" };
      const { invitationId } = JSON.parse(previous.response_body) as { invitationId: string };
      const made = await loadClaimInvitation(tx, { id: invitationId });
      return made && (await invitationState(tx, made, now)) === "usable"
        ? { outcome: "created", invitation: view(made) }
        : { outcome: "invitation_not_pending" };
    }

    const { rows } = await tx.query("SELECT 1 FROM accounts WHERE person_id = $1", [personId]);
    if (rows.length) return { outcome: "person_has_account" };
    // The router's check of the account was made before this transaction.
    const active = await tx.query("SELECT 1 FROM accounts WHERE id = $1 AND status = 'active'", [
      principal.accountId,
    ]);
    if (!active.rows.length) return { outcome: "unauthenticated" };
    if (await emailInUse(tx, email)) return { outcome: "email_in_use" };

    const kind = via === "guardian" ? "guardian_invite" : "admin_invite";
    await holdInviterRight(tx, { kind, personId }, principal);

    const actor = { accountId: principal.accountId, via };
    const earlier = await loadClaimInvitation(tx, { pendingFor: personId });
    if (earlier) {
      const status = earlier.expiresAt.getTime() <= now.getTime() ? "expired" : "revoked";
      await endClaimInvitation(tx, earlier, { status }, now);
      await auditInvitation(tx, `claim_invitation_${status}`, earlier, actor, now);
    }

    const invitation = {
      id: nextId(),
      tokenId: nextId(),
      personId,
      kind,
      email,
      invitedByAccountId: principal.accountId,
    } as const;
    await insertClaimInvitation(tx, invitation, now);
    await auditInvitation(tx, "claim_invitation_created", invitation, actor, now, checked.value);
    await notifications.notify(tx, { id: "invitedToClaim", invitationId: invitation.id });
    if (kind === "admin_invite")
      await notifications.notify(tx, {
        id: "guardianToldOfInvitation",
        invitationId: invitation.id,
      });
    const response = JSON.stringify({ invitationId: invitation.id });
    await rememberCreation(tx, key, nextId, previous?.id, requestHash, response, now);
    const saved = await loadClaimInvitation(tx, { id: invitation.id });
    if (!saved) throw new Error("Claim invitation was not saved");
    return { outcome: "created", invitation: view(saved) };
  });
}

/** By any guardian of the person, whoever invited, or an Administrator. */
export function revokeClaimInvitation(
  { transactions, clock }: Pick<Deps, "transactions" | "clock">,
  principal: AccountPrincipal,
  invitationId: string,
): Promise<"revoked" | "not_found" | "invitation_not_pending"> {
  return transactions.write("claim_invitation.revoke", async (tx) => {
    const now = clock.now();
    const invitation = await loadClaimInvitation(tx, { id: invitationId });
    if (!invitation) return "not_found";
    const { may, via } = await mayInvite(tx, principal, invitation.personId, finnishToday(now));
    if (!may) return "not_found";
    if (invitation.status !== "pending" || invitation.expiresAt.getTime() <= now.getTime())
      return "invitation_not_pending";
    await endClaimInvitation(tx, invitation, { status: "revoked" }, now);
    const actor = { accountId: principal.accountId, via };
    await auditInvitation(tx, "claim_invitation_revoked", invitation, actor, now);
    return "revoked";
  });
}

type Unusable = "not_found" | Exclude<InvitationState, "usable">;

async function findByToken(db: Tx, token: string, now: Date) {
  const invitation = await loadClaimInvitation(db, { tokenHash: claimTokenHash(token) });
  if (!invitation) return { outcome: "not_found" } as const;
  const state = await invitationState(db, invitation, now);
  return state === "usable"
    ? ({ outcome: "usable", invitation } as const)
    : ({ outcome: state } as const);
}

export type Preview =
  | { readonly outcome: Unusable }
  | {
      readonly outcome: "usable";
      readonly names: { personFirstName: string; inviterFirstName: string | null };
    };

/** What the landing page shows. Changes nothing. */
export async function previewClaimInvitation(db: Tx, token: string, now: Date): Promise<Preview> {
  const found = await findByToken(db, token, now);
  if (found.outcome !== "usable") return found;
  const names = await invitationFirstNames(db, found.invitation.id);
  return names ? { outcome: "usable", names } : { outcome: "not_found" };
}

export type Redemption =
  | {
      readonly outcome: "created";
      readonly accountId: string;
      readonly personId: string;
      readonly invitationId: string;
    }
  | {
      readonly outcome:
        Unusable | "person_has_account" | "email_in_use" | "account_exists" | "unauthenticated";
    };

/**
 * Creates the account of the invited Person for a new identity, at any age, with no matching and
 * no approval (BR-ID-019). Of two redemptions at once, one gets a conflict and finds the
 * invitation used on its next attempt.
 */
export function redeemClaimInvitation(
  { transactions, clock, notifications }: Deps,
  subject: string,
  token: string,
): Promise<Redemption> {
  const accountId = uuidv7Generator(clock)();
  return transactions.write("claim_invitation.accept", async (tx): Promise<Redemption> => {
    const now = clock.now();
    const found = await findByToken(tx, token, now);
    if (found.outcome !== "usable") return found;
    const { invitation } = found;
    if (invitation.hasAccount) return { outcome: "person_has_account" };
    // The account's address is the one this identity has verified, not the invited one.
    const email = await identityEmail(tx, subject);
    if (email === undefined) return { outcome: "unauthenticated" };
    const { personId, id: invitationId } = invitation;
    const own = await tx.query("SELECT 1 FROM accounts WHERE local_subject = $1", [subject]);
    if (own.rows.length) return { outcome: "account_exists" };
    if (await emailInUse(tx, email)) return { outcome: "email_in_use" };

    const { inviterAccountId, inviterPersonId } = invitation;
    await holdInviterRight(
      tx,
      invitation,
      inviterAccountId && inviterPersonId
        ? { accountId: inviterAccountId, personId: inviterPersonId }
        : null,
    );
    const ids = { accountId, personId };
    if (!(await insertAccountRow(tx, subject, ids, createdBy[invitation.kind])))
      throw new Error("The invited person's account was not saved");
    await endClaimInvitation(tx, invitation, { status: "accepted", accountId }, now);
    const actor = { accountId, via: "self" };
    await auditInvitation(tx, "claim_invitation_accepted", invitation, actor, now);
    await notifications.notify(tx, { id: "invitationAccepted", invitationId });
    return { outcome: "created", accountId, personId, invitationId };
  });
}
