// `approveDelegationRequest`, `rejectDelegationRequest` and `revokeDelegation`
// (features/delegations.md BR-ID-033 to BR-ID-040). What the caller may do comes from the
// authorization layer (`delegationActions`), asked again with what the transaction reads: a link
// that ended or a birthday that passed after the router's check counts (hard rule 4).
import {
  authorize,
  delegationActions,
  delegationResource,
  guardianApprovalMethod,
  isAdministratorOver,
  type AccountPrincipal,
  type ApprovalMethod,
  type DelegationAction,
  type Principal,
  type ResourceFacts,
} from "@judokisa/authz";
import { isUuidV7, type Tx } from "@judokisa/db";
import { appendAudit, type AuditEntry } from "../audit.ts";
import { nextUpdatedAt, version } from "../competitions/version.ts";
import { reloadCaller } from "../persons/profile-repository.ts";
import { finnishToday } from "../principal.ts";
import type { FieldIssue } from "../problem.ts";
import type { Database, Services } from "../route.ts";
import { validateVerificationCheck, type VerificationCheck } from "../verification-check.ts";
import { loadGuardianFamilyInvolvement } from "./administered-links.ts";
import {
  activateRequest,
  endDelegation,
  holdGuardianLink,
  loadDelegation,
  type StoredDelegation,
} from "./delegation-repository.ts";
import { requestExpiresAt } from "./open-requests.ts";

/** What the operation asks for. `end` is to revoke, to step down or to cancel a request. */
export type Decision = "approve" | "reject" | "end";

export interface DelegationState {
  readonly id: string;
  readonly version: string;
  readonly type: StoredDelegation["type"];
  readonly status: StoredDelegation["status"];
  readonly endReason: string | null;
}

export type DecisionResult =
  | { readonly outcome: "saved"; readonly delegation: DelegationState }
  | { readonly outcome: "version_mismatch"; readonly etag: string }
  | { readonly outcome: "validation_failed"; readonly errors: readonly FieldIssue[] }
  | {
      readonly outcome:
        | "not_found"
        | "forbidden"
        | "request_not_pending"
        | "request_expired"
        | "request_pending"
        | "delegation_ended";
    };

type Notify = Pick<Services, "notifications">;

/** The scope facts for the router's check; null looks like an unknown ID. */
export async function delegationScope(
  db: Database,
  principal: Principal,
  delegationId: string,
  now: Date,
): Promise<ResourceFacts | null> {
  const stored = isUuidV7(delegationId)
    ? await loadDelegation(db, delegationId, finnishToday(now))
    : null;
  return stored && delegationResource(principal, stored);
}

export function decideDelegation(
  { transactions, clock, notifications }: Pick<Services, "transactions" | "clock"> & Notify,
  {
    principal,
    delegationId,
    ifMatch,
    decision,
    verification,
  }: {
    readonly principal: AccountPrincipal;
    readonly delegationId: string;
    readonly ifMatch: string;
    readonly decision: Decision;
    readonly verification?: Readonly<Record<string, unknown>>;
  },
): Promise<DecisionResult> {
  return transactions.write(`delegation.${decision}`, async (tx): Promise<DecisionResult> => {
    const now = clock.now();
    const today = finnishToday(now);
    const stored = await loadDelegation(tx, delegationId, today);
    if (!stored) return { outcome: "not_found" };
    const caller = await reloadCaller(tx, principal, stored.subjectPersonId, today);
    if (!authorize(caller, "delegation.manage", delegationResource(caller, stored)).allowed)
      return { outcome: "not_found" };

    const status = openStatus(stored, now);
    const familyInvolved =
      status && isAdministratorOver(caller, stored.subjectPersonId)
        ? (
            await loadGuardianFamilyInvolvement(
              tx,
              [caller.personId],
              [stored.subjectPersonId],
              now,
            )
          ).length > 0
        : undefined;
    const action = status && chosenAction(caller, { ...stored, status }, decision, familyInvolved);
    if (action === "forbidden") return { outcome: "forbidden" };
    const etag = version(stored.updatedAt);
    if (etag !== ifMatch) return { outcome: "version_mismatch", etag };
    if (!action) {
      if (stored.status === "requested")
        await endOverdueRequest(tx, { notifications }, stored, now);
      return { outcome: endedOutcome(stored, decision) };
    }
    if (action === "request_pending" || action === "request_not_pending")
      return { outcome: action };
    const method =
      action === "approve" || action === "reject"
        ? guardianApprovalMethod(caller, stored, familyInvolved)
        : null;
    const checked =
      action === "approve"
        ? validateVerificationCheck(verification ?? {}, method === "administrator")
        : null;
    if (checked && !checked.ok) return { outcome: "validation_failed", errors: checked.errors };
    return {
      outcome: "saved",
      delegation: await save(
        tx,
        { notifications },
        caller,
        stored,
        action,
        now,
        method,
        checked?.value,
      ),
    };
  });
}

/** The status as of now, or null when it has ended, also when no job has ended it yet. */
export function openStatus(stored: StoredDelegation, now: Date): "requested" | "active" | null {
  if (stored.type === "guardian" && !stored.subjectIsMinor) return null;
  if (stored.status === "requested")
    return requestExpiresAt(stored.requestedAt) > now ? "requested" : null;
  return stored.status === "active" ? "active" : null;
}

type OpenDelegation = StoredDelegation & { readonly status: "requested" | "active" };

/** What the decision means for an open link or request, or why the caller can't make it. */
function chosenAction(
  caller: AccountPrincipal,
  open: OpenDelegation,
  decision: Decision,
  familyInvolved: boolean | undefined,
): DelegationAction | "forbidden" | "request_pending" | "request_not_pending" {
  const actions = delegationActions(caller, open, familyInvolved);
  if (decision !== "end") {
    if (open.status === "active") return "request_not_pending";
    return actions.includes(decision) ? decision : "forbidden";
  }
  const ends = actions.find((action) => action !== "approve" && action !== "reject");
  if (ends) return ends;
  // Point an Administrator to rejection only when they can reject the request.
  return isAdministratorOver(caller, open.subjectPersonId) && actions.includes("reject")
    ? "request_pending"
    : "forbidden";
}

function endedOutcome({ status, endReason }: StoredDelegation, decision: Decision) {
  if (decision === "end") return "delegation_ended";
  const expired =
    status === "requested" ||
    (status === "rejected" && (endReason === "request_expired" || endReason === "turned_18"));
  return expired ? "request_expired" : "request_not_pending";
}

const VIA: Record<ApprovalMethod, string> = {
  athlete_approval: "self",
  existing_guardian_invite: "guardian",
  administrator: "administrator",
};

async function save(
  tx: Tx,
  { notifications }: Notify,
  caller: AccountPrincipal,
  stored: StoredDelegation,
  action: DelegationAction,
  now: Date,
  method: ApprovalMethod | null,
  check: VerificationCheck | undefined,
): Promise<DelegationState> {
  const { id, type, subjectPersonId } = stored;
  const updatedAt = nextUpdatedAt(stored.updatedAt, now);
  const state = (status: StoredDelegation["status"], endReason: string | null) => ({
    id,
    version: version(updatedAt),
    type,
    status,
    endReason,
  });
  const audit = (via: string, entry: Pick<AuditEntry, "action" | "after" | "verificationMethod">) =>
    appendAudit(tx, {
      occurredAt: now,
      actorAccountId: caller.accountId,
      ...(via === "self" ? {} : { onBehalfOfPersonId: subjectPersonId }),
      via,
      entityType: "delegation",
      entityId: id,
      before: { status: stored.status },
      ...entry,
    });
  const end = { id, endedByAccountId: caller.accountId, now, updatedAt };

  switch (action) {
    case "approve":
    case "reject": {
      if (!method) throw new Error("A decision without a verification method");
      if (method === "existing_guardian_invite")
        await holdGuardianLink(tx, caller.personId, subjectPersonId);
      if (action === "approve") {
        await activateRequest(tx, {
          id,
          method,
          approvedByAccountId: caller.accountId,
          now,
          updatedAt,
        });
        await audit(VIA[method], {
          action: "delegation_approved",
          after: { status: "active", ...check },
          verificationMethod: method,
        });
        await notifications.notify(tx, { id: "guardianRequestDecided", delegationId: id });
        await notifications.notify(tx, { id: "guardianLinkChanged", created: id });
        return state("active", null);
      }
      await endDelegation(tx, { ...end, status: "rejected", endReason: "rejected" });
      await audit(VIA[method], {
        action: "delegation_rejected",
        after: { status: "rejected", endReason: "rejected" },
      });
      await notifications.notify(tx, { id: "guardianRequestDecided", delegationId: id });
      return state("rejected", "rejected");
    }
    case "cancel":
    case "step_down":
    case "revoke": {
      const endReason = action === "revoke" ? "revoked" : "stepped_down";
      await endDelegation(tx, { ...end, status: "revoked", endReason });
      await audit(action === "revoke" ? "administrator" : "self", {
        action: "delegation_revoked",
        after: { status: "revoked", endReason },
      });
      // A cancelled request never was a link: nobody is told.
      if (action !== "cancel")
        await notifications.notify(tx, { id: "guardianLinkChanged", ended: id });
      return state("revoked", endReason);
    }
  }
}

/**
 * Ends a request whose time has run out (BR-ID-035, delegations.md §10) and tells the requester.
 * Nobody decided it, so no account is saved. The caller has checked in the same transaction that
 * the request is still `requested` and overdue.
 */
export async function endOverdueRequest(
  tx: Tx,
  { notifications }: Notify,
  { id, subjectIsMinor, updatedAt }: StoredDelegation,
  now: Date,
  /** The job that found it, if one did. */
  via?: string,
): Promise<void> {
  const endReason = subjectIsMinor ? "request_expired" : "turned_18";
  await endDelegation(tx, {
    id,
    status: "rejected",
    endReason,
    endedByAccountId: null,
    now,
    updatedAt: nextUpdatedAt(updatedAt, now),
  });
  await appendAudit(tx, {
    occurredAt: now,
    actorAccountId: null,
    ...(via === undefined ? {} : { via }),
    action: "delegation_request_expired",
    entityType: "delegation",
    entityId: id,
    before: { status: "requested" },
    after: { status: "rejected", endReason },
  });
  await notifications.notify(tx, { id: "guardianRequestDecided", delegationId: id });
}
