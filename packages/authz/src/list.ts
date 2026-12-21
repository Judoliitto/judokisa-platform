// The authorization decision for a list (specs/authorization.md §10): which part of the
// collection the caller's grants cover, so the list can be filtered in the query instead of
// loading everything and dropping rows. Same steps as `authorize` (§5) up to the scope, which
// becomes a filter instead of a check on one resource.
//
// Deny is the default: a grant whose scope a list cannot filter on yet (own, self, club) covers
// nothing here.

import {
  accountRoles,
  expandRoles,
  grantsOf,
  isActionId,
  type DenyReason,
  type HeldRoles,
  type Principal,
} from "./authorize.ts";
import { actions } from "./permissions.generated.ts";

/** The part of a collection the caller may list. */
export type ListFilter =
  | { readonly all: true }
  /** Only records of these competitions (`competition` scope). Never empty. */
  | { readonly all: false; readonly competitionIds: readonly string[] };

export type ListDecision =
  | { readonly allowed: true; readonly filter: ListFilter }
  | { readonly allowed: false; readonly reason: DenyReason };

/**
 * Decides which records of a collection the principal may list for the action: every record
 * (a grant with scope `all`), those of the competitions where they hold a role granted
 * `competition`, or none (denied).
 */
export function authorizeList(principal: Principal, action: string): ListDecision {
  if (!isActionId(action)) return deny("unknown_action");
  if (actions[action].status !== "active") return deny("action_not_active");

  let held: HeldRoles;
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
  for (const [role, scope] of grantsOf(action)) {
    if (!expanded.has(role)) continue;
    granted = true;
    if (scope === "all") return { allowed: true, filter: { all: true } };
    if (scope === "competition") {
      for (const id of held.competitionIds?.get(role) ?? []) competitionIds.add(id);
    }
  }
  if (!granted) return deny("not_granted");
  if (competitionIds.size === 0) return deny("out_of_scope");
  return { allowed: true, filter: { all: false, competitionIds: [...competitionIds].sort() } };
}

function deny(reason: DenyReason): ListDecision {
  return { allowed: false, reason };
}
