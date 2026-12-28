// The authorization decision for a list (specs/authorization.md §10): which part of the
// collection the caller's grants cover, so the list can be filtered in the query instead of
// loading everything and dropping rows. Same steps as `authorize` (§5) up to the scope, which
// becomes a filter instead of a check on one resource.
//
// Deny is the default: a grant that gives the list nothing to filter by covers nothing.

import {
  accountRoles,
  CLUB_CAPABILITIES,
  expandRoles,
  grantsOf,
  isActionId,
  OWN_CAPABILITY,
  PERSON_CAPABILITY,
  selfHasCapability,
  type DenyReason,
  type HeldRoles,
  type Principal,
  type Scope,
} from "./authorize.ts";
import { actions } from "./permissions.generated.ts";

/** The part of a collection the caller may list. */
export type ListFilter =
  | { readonly all: true }
  /** The records that any of these covers. At least one is not empty. */
  | {
      readonly all: false;
      /** Records of these competitions (`competition` scope). */
      readonly competitionIds: readonly string[];
      /** Records about these persons and nobody else (`own` and `self` scope). */
      readonly personIds: readonly string[];
      /** Records about anyone in these clubs' scope (`club` scope, BR-AUTH-006). */
      readonly clubIds: readonly string[];
    };

export type ListDecision =
  | { readonly allowed: true; readonly filter: ListFilter }
  | { readonly allowed: false; readonly reason: DenyReason };

/**
 * Decides which records of a collection the principal may list for the action: every record
 * (a grant with scope `all`), those of the competitions, persons and clubs that their other
 * grants cover, or none (denied). `scopes` leaves out the grants with any other scope, for a list
 * that is narrower than what the caller may open one by one (e.g. "my registrations").
 */
export function authorizeList(
  principal: Principal,
  action: string,
  scopes?: readonly Scope[],
): ListDecision {
  if (!isActionId(action)) return deny("unknown_action");
  if (actions[action].status !== "active") return deny("action_not_active");

  let held: HeldRoles;
  const account = principal.kind === "account" ? principal : undefined;
  switch (principal.kind) {
    case "results_client":
    case "action_token":
      // Confined to their one record (§3): never a list.
      return deny("principal_restricted");
    case "visitor":
    case "public_read_app":
    case "new_identity":
      held = { roles: ["public"] };
      break;
    case "account":
      held = accountRoles(principal);
      break;
  }

  const expanded = expandRoles(held.roles);
  let granted = false;
  const competitionIds = new Set<string>();
  const personIds = new Set<string>();
  const clubIds = new Set<string>();
  for (const [role, scope] of grantsOf(action)) {
    if (!expanded.has(role) || (scopes && !scopes.includes(scope))) continue;
    granted = true;
    switch (scope) {
      case "all":
        // No list has an action that the age rules deny to a minor on their own record (BR-ADM-009).
        return { allowed: true, filter: { all: true } };
      case "competition":
        for (const id of held.competitionIds?.get(role) ?? []) competitionIds.add(id);
        break;
      case "club": {
        const needs = PERSON_CAPABILITY[action];
        if (needs !== undefined && !CLUB_CAPABILITIES.has(needs)) break;
        for (const id of held.clubIds?.get(role) ?? []) clubIds.add(id);
        break;
      }
      case "self":
        if (account) personIds.add(account.personId);
        break;
      case "own": {
        if (!account) break;
        const needs = OWN_CAPABILITY[action];
        if (needs === undefined || selfHasCapability(needs, account.age))
          personIds.add(account.personId);
        for (const id of account.guardianFor ?? []) personIds.add(id);
        break;
      }
    }
  }
  if (!granted) return deny("not_granted");
  if (!competitionIds.size && !personIds.size && !clubIds.size) return deny("out_of_scope");
  return {
    allowed: true,
    filter: {
      all: false,
      competitionIds: [...competitionIds].sort(),
      personIds: [...personIds].sort(),
      clubIds: [...clubIds].sort(),
    },
  };
}

function deny(reason: DenyReason): ListDecision {
  return { allowed: false, reason };
}
