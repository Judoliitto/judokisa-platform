// Who may do what to one delegation (specs/authorization.md §6.3, "`delegation.manage` in
// detail"). The action `delegation.manage` alone doesn't tell: approving and revoking differ by the
// type of the delegation and by the caller's place in it. So the check has two steps, both here:
//   1. `delegationResource` gives the scope facts for `authorize`: who has anything to do with it.
//      Everyone else gets 404.
//   2. `delegationActions` gives what the caller may do to it. Anything else is 403.
import {
  isAdministratorOver,
  type AccountPrincipal,
  type Principal,
  type ResourceFacts,
} from "./authorize.ts";

export type DelegationType = "guardian" | "coach" | "trusted_helper";

export interface DelegationFacts {
  readonly type: DelegationType;
  readonly subjectPersonId: string;
  readonly delegatePersonId: string;
  readonly requestedByAccountId: string;
}

/** `requested` and `active` as of now: an overdue request or link has ended, whatever is stored. */
export interface OpenDelegation extends DelegationFacts {
  readonly status: "requested" | "active";
}

export type DelegationAction = "approve" | "reject" | "cancel" | "revoke" | "step_down";

/** `verification_method` of a guardian request that is approved with `delegation.manage`. */
export type ApprovalMethod = "athlete_approval" | "existing_guardian_invite" | "administrator";

/**
 * The scope facts of a delegation (§5.1): it is about its subject and, for the delegate
 * themselves, about them. A requester thus reaches their own request without any scope over the
 * person it is about.
 */
export function delegationResource(
  principal: Principal,
  delegation: DelegationFacts,
): ResourceFacts {
  const own = principal.kind === "account" && principal.personId === delegation.delegatePersonId;
  return { personIds: [own ? delegation.delegatePersonId : delegation.subjectPersonId] };
}

/**
 * As whom the caller may approve or reject a guardian request (BR-ID-033), or null when they may
 * not. The first that fits, in the order of the contract. Never the one who made it or would
 * become the guardian, whatever their roles (BR-AUTH-012), and never a child under 13
 * (BR-AUTH-010), also when they are an Administrator (BR-ADM-009). A vouching club has an action of
 * its own, `guardian_link.vouch`. Pass `familyInvolved` when considering the Administrator role
 * (BR-ADM-025). Without this fact only the family paths are considered.
 */
export function guardianApprovalMethod(
  principal: Principal,
  { type, subjectPersonId, delegatePersonId, requestedByAccountId }: DelegationFacts,
  familyInvolved?: boolean,
): ApprovalMethod | null {
  if (principal.kind !== "account" || type !== "guardian") return null;
  if (principal.accountId === requestedByAccountId || principal.personId === delegatePersonId)
    return null;
  if (principal.personId === subjectPersonId && (principal.age ?? 0) >= 13)
    return "athlete_approval";
  if (principal.guardianFor?.includes(subjectPersonId)) return "existing_guardian_invite";
  return mayAdministerGuardianLink(principal, subjectPersonId, familyInvolved)
    ? "administrator"
    : null;
}

/** BR-ADM-025. Only a caller whose family involvement has been checked may use the role. */
function mayAdministerGuardianLink(
  principal: AccountPrincipal,
  subjectPersonId: string,
  familyInvolved: boolean | undefined,
): boolean {
  return (
    familyInvolved === false &&
    isAdministratorOver(principal, subjectPersonId) &&
    !principal.guardianFor?.includes(subjectPersonId)
  );
}

/**
 * What the caller may do to a delegation that is open now (BR-ID-039, BR-ID-040). A guardian is
 * removed only by an Administrator: never by another guardian or by the child, whatever the child's
 * roles (BR-ADM-009). Coach and trusted helper links have no actions until they are built (Q135).
 */
export function delegationActions(
  principal: Principal,
  delegation: OpenDelegation,
  familyInvolved?: boolean,
): readonly DelegationAction[] {
  if (principal.kind !== "account" || delegation.type !== "guardian") return [];
  if (delegation.status === "requested") {
    if (principal.accountId === delegation.requestedByAccountId) return ["cancel"];
    return guardianApprovalMethod(principal, delegation, familyInvolved)
      ? ["approve", "reject"]
      : [];
  }
  if (principal.personId === delegation.delegatePersonId) return ["step_down"];
  return mayAdministerGuardianLink(principal, delegation.subjectPersonId, familyInvolved)
    ? ["revoke"]
    : [];
}
