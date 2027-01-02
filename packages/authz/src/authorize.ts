// The authorization decision (specs/authorization.md §5), driven by the matrix generated from
// specs/permissions.yaml. One function decides every API request; the API router calls it
// before any handler runs (hard rule 1).
//
// Deny is the default: anything this module cannot positively match to a grant is denied.

import { actions, roles } from "./permissions.generated.ts";

export type ActionId = keyof typeof actions;
export type RoleId = keyof typeof roles;
export type Scope = "all" | "own" | "self" | "club" | "competition";

type RoleKind = (typeof roles)[RoleId]["kind"];
export type FederationRoleId = {
  [R in RoleId]: (typeof roles)[R]["kind"] extends "federation" ? R : never;
}[RoleId];
export type CompetitionRoleId = {
  [R in RoleId]: (typeof roles)[R]["kind"] extends "competition" ? R : never;
}[RoleId];
export type ClubRoleId = {
  [R in RoleId]: (typeof roles)[R]["kind"] extends "club" ? R : never;
}[RoleId];

/** Who is calling (authorization.md §3). Every request resolves to exactly one. */
export type Principal =
  | { readonly kind: "visitor" }
  /** An outside app with a valid key; `credentialId` tells which of the app's keys (BR-API-018). */
  | { readonly kind: "public_read_app"; readonly appId: string; readonly credentialId: string }
  /** A verified identity-service user with no account yet; `subject` is its user ID (ADR-0004). */
  | { readonly kind: "new_identity"; readonly subject: string }
  | AccountPrincipal
  | {
      readonly kind: "results_client";
      readonly appId: string;
      readonly competitionId: string;
    }
  | {
      readonly kind: "action_token";
      readonly action: ActionId;
      readonly recordId: string;
    };

export type PrincipalKind = Principal["kind"];

/** A signed-in account and the facts loaded for it from the database (§4), never from a token. */
export interface AccountPrincipal {
  readonly kind: "account";
  readonly accountId: string;
  readonly personId: string;
  readonly federationRoles: readonly FederationRoleId[];
  readonly competitionRoles: readonly {
    readonly role: CompetitionRoleId;
    readonly competitionId: string;
  }[];
  readonly clubRoles: readonly { readonly role: ClubRoleId; readonly clubId: string }[];
  /** Holds a referee licence level (§2.5). */
  readonly referee: boolean;
  /** Age in whole years from the exact date of birth, Europe/Helsinki; null if unknown (treated as a minor, §7). */
  readonly age: number | null;
  /**
   * Children with an effective guardian delegation (§6.1), evaluated on this request. Only
   * guardians: a coach or trusted helper link gives no rights until they are built (Q135), and
   * then needs its own capabilities (§6.2), not a place in this list.
   */
  readonly guardianFor?: readonly string[];
}

/**
 * The scope facts of the resource the action is about, loaded by the operation before the
 * check (§5.1). Leave out what does not apply; a scoped grant never covers a missing fact.
 */
export interface ResourceFacts {
  /** The competition the resource belongs to. */
  readonly competitionId?: string;
  /** Clubs whose `club` scope covers it: for a person, clubs with a confirmed, unblocked membership. */
  readonly clubIds?: readonly string[];
  /** Persons the resource is about (a profile, an entry's participants). */
  readonly personIds?: readonly string[];
  /** The record itself, for action-token principals. */
  readonly recordId?: string;
  /**
   * The competition is completed or cancelled. Some access ends then (BR-AUTH-017), and isn't given
   * either when this is left out: see `ENDS_WITH_COMPETITION`.
   */
  readonly competitionEnded?: boolean;
}

export type DenyReason =
  | "operation_not_offered"
  | "unknown_action"
  | "action_not_active"
  | "principal_restricted"
  | "not_granted"
  | "out_of_scope"
  | "missing_capability"
  | "competition_ended";

export type Decision =
  | { readonly allowed: true; readonly scope: Scope }
  | { readonly allowed: false; readonly reason: DenyReason };

/** Capabilities of §6.2 that the layer checks. */
export type Capability =
  | "register"
  | "view_contact"
  | "edit_contact"
  | "edit_public_profile"
  | "edit_identity"
  | "manage_helpers"
  | "add_guardian"
  | "view_full_record";

/**
 * §6.3: the capability a person-side action needs when the covering grant is `own` or `club`.
 * Field-level rules (e.g. which profile fields) are conditions checked by the feature module
 * afterwards. `club_membership.manage` needs `manage_helpers` on the person side only; with
 * `club` scope it is the club's own action and needs no person capability.
 *
 * `delegation.manage` is not here: what it needs depends on the operation and the delegation's
 * type. `delegationActions` (delegations.ts) decides on an existing link or request. Invitations to
 * act for a person and club blocks have no rule yet: each needs a decision per type there when it
 * is built (BR-ID-037, BR-ID-046). Not `hasPersonCapability`, which is also true for Administrators.
 */
export const PERSON_CAPABILITY: Partial<Record<ActionId, Capability>> = {
  "registration.create": "register",
  "registration.edit": "register",
  "profile.edit": "edit_contact",
  "competitor_record.view_full": "view_full_record",
  "claim_invitation.create": "add_guardian",
};
export const OWN_CAPABILITY: Partial<Record<ActionId, Capability>> = {
  ...PERSON_CAPABILITY,
  "club_membership.manage": "manage_helpers",
};
/**
 * What a minor needs as themselves on their own record, also when a role covers every record
 * (BR-ADM-009). The last two have no `own` grant, so only a role with the scope `all` reaches them.
 */
const MINOR_OWN_CAPABILITY: Partial<Record<ActionId, Capability>> = {
  ...OWN_CAPABILITY,
  "guardian_link.vouch": "add_guardian",
  "profile_picture.remove": "edit_public_profile",
};

/** §6.2, Club Representative column. */
export const CLUB_CAPABILITIES: ReadonlySet<Capability> = new Set(["register", "view_full_record"]);

/** §6.2 "Athlete themselves" with the age limits of §7. Unknown age counts as a minor. */
export function selfHasCapability(capability: Capability, age: number | null): boolean {
  const years = age ?? 0;
  switch (capability) {
    case "register":
    case "view_contact":
    case "edit_contact":
    case "view_full_record":
      return true;
    case "edit_identity":
      return years >= 18;
    case "edit_public_profile":
    case "manage_helpers":
      return years >= 13;
    case "add_guardian":
      return false;
  }
}

/**
 * Whether the caller acts for the person as an Administrator. Never on their own record: there the
 * role adds nothing to what they may do as themselves at their age (BR-ADM-009, hard rule 4). Ask
 * this, not the role, wherever an Administrator may do more to a person than others.
 */
export function isAdministratorOver(principal: Principal, personId: string): boolean {
  return (
    principal.kind === "account" &&
    principal.personId !== personId &&
    principal.federationRoles.includes("administrator")
  );
}

/**
 * Whether the age rules keep a minor from the action on a resource that is about them, whatever
 * their roles (BR-ADM-009). Unknown age counts as a minor (BR-AUTH-011).
 */
function isDeniedToMinor(
  action: ActionId,
  { personIds }: ResourceFacts,
  { personId, age }: AccountPrincipal,
): boolean {
  const needs = MINOR_OWN_CAPABILITY[action];
  return (
    needs !== undefined &&
    (age ?? 0) < 18 &&
    (personIds?.includes(personId) ?? false) &&
    !selfHasCapability(needs, age)
  );
}

/**
 * Whether the caller has the capability over the person as themselves (with the age limits of §7),
 * as their guardian, who has every one, or as an Administrator over somebody else's record. Only for
 * which fields of a profile the caller sees or may change (§6.3, §8). It doesn't decide who may
 * invite a delegate or block a club: §6.3 gives those to fewer callers. A Club Representative's or
 * competition staff's rights are not counted: `authorize` decides those.
 */
export function hasPersonCapability(
  principal: Principal,
  capability: Capability,
  personId: string,
): boolean {
  if (principal.kind !== "account") return false;
  return (
    (personId === principal.personId && selfHasCapability(capability, principal.age)) ||
    (principal.guardianFor?.includes(personId) ?? false) ||
    isAdministratorOver(principal, personId)
  );
}

/**
 * Whether the caller sees a person's phone, email and address (§8 "Contact": `view_contact`):
 * the person, their guardians and Administrators. A Club Representative or competition staff
 * role never gives it.
 */
export function canViewContact(principal: Principal, personId: string): boolean {
  return hasPersonCapability(principal, "view_contact", personId);
}

/** What a caller may do with the entries of a competition as a whole, from the matrix alone. */
export interface EntryRights {
  /** See every entry (`registration.view_all`, BR-REG-101). */
  readonly canView: boolean;
  /** Change and withdraw any entry (`registration.edit`, BR-REG-103). */
  readonly canEdit: boolean;
  /** Promote from the waiting list by hand (`registration.manage_waitlist`, BR-REG-104). */
  readonly canPromote: boolean;
  /** Put more entries in than there is room for (`mayExceedCapacity`, BR-REG-107). */
  readonly canExceedCapacity: boolean;
}

/**
 * Whether the caller may register, promote or move entries beyond the capacity of the competition
 * or a category (BR-REG-107): a condition of those actions, not an action of its own. Going over the
 * capacity needs the right to set it, which a Competition Responsible doesn't have (Q225).
 */
export function mayExceedCapacity(principal: Principal, competitionId: string): boolean {
  return authorize(principal, "competition.edit_settings", { competitionId }).allowed;
}

/**
 * The caller's rights over every entry of the competition, so that a client can show or leave out
 * what they give. The entry's own person and club are no facts here, so rights over one's own or
 * one's club's entries don't count. Each operation still authorizes its own request.
 */
export function entryRights(principal: Principal, competitionId: string): EntryRights {
  const may = (action: ActionId) => authorize(principal, action, { competitionId }).allowed;
  return {
    canView: may("registration.view_all"),
    canEdit: may("registration.edit"),
    canPromote: may("registration.manage_waitlist"),
    canExceedCapacity: mayExceedCapacity(principal, competitionId),
  };
}

/** Which parts of a competition's setup a caller may edit, from the matrix alone (BR-CMP-014). */
export interface EditRights {
  /** `competition.edit_settings`. */
  readonly canEditSettings: boolean;
  /** `competition.edit_logistics`. */
  readonly canEditLogistics: boolean;
  /** `video.manage`. */
  readonly canEditVideo: boolean;
  /** Change the level to or from KV: a settings edit that also needs `competition.create_kv` (BR-CMP-007). */
  readonly canChangeKvLevel: boolean;
  /** `competition.change_status`: publish, cancel and complete (BR-CMP-020 to BR-CMP-022). */
  readonly canChangeStatus: boolean;
}

/**
 * The caller's rights to edit the competition, so that a client can show the other parts
 * read-only. Each operation still authorizes its own request.
 */
export function editRights(principal: Principal, competitionId: string): EditRights {
  const may = (action: ActionId) => authorize(principal, action, { competitionId }).allowed;
  const canEditSettings = may("competition.edit_settings");
  return {
    canEditSettings,
    canEditLogistics: may("competition.edit_logistics"),
    canEditVideo: may("video.manage"),
    canChangeKvLevel: canEditSettings && may("competition.create_kv"),
    canChangeStatus: may("competition.change_status"),
  };
}

/** The results client's only actions (§3). */
const RESULTS_CLIENT_ACTIONS: ReadonlySet<string> = new Set([
  "results.upload",
  "results.view_upload_status",
]);

/**
 * What a competition's own staff may do only until it is completed or cancelled (BR-AUTH-017). Roles
 * with the scope `all` keep the action.
 */
const ENDS_WITH_COMPETITION: ReadonlySet<ActionId> = new Set(["results.upload"]);

export function isActionId(value: string): value is ActionId {
  return Object.hasOwn(actions, value);
}

/** Every role the given roles imply, following `inherits` (§5 step 4). */
export function expandRoles(given: Iterable<RoleId>): Set<RoleId> {
  const result = new Set<RoleId>();
  const queue = [...given];
  for (let role = queue.pop(); role !== undefined; role = queue.pop()) {
    if (result.has(role)) continue;
    result.add(role);
    queue.push(...(roles[role].inherits as readonly RoleId[]));
  }
  return result;
}

/** The grants of an action. `open` cells are not grants (BR-AUTH-002). */
export function grantsOf(action: ActionId): ReadonlyMap<RoleId, Scope> {
  return new Map(Object.entries(actions[action].grants) as [RoleId, Scope][]);
}

/** True when the action is granted to visitors, so signing in is not what is missing. */
export function isPublicAction(action: ActionId): boolean {
  return actions[action].status === "active" && grantsOf(action).get("public") === "all";
}

export function roleKind(role: RoleId): RoleKind {
  return roles[role].kind;
}

const hasKind = (role: string, kind: RoleKind) =>
  Object.hasOwn(roles, role) && roleKind(role as RoleId) === kind;

/**
 * Whether a stored role is a federation role of the matrix. A dropped role can stay in the
 * database: whoever loads roles leaves it out, so that it gives no rights and fails no request.
 */
export function isFederationRole(role: string): role is FederationRoleId {
  return hasKind(role, "federation");
}

/** The same for a role on a competition's staff list. */
export function isCompetitionRole(role: string): role is CompetitionRoleId {
  return hasKind(role, "competition");
}

/**
 * Decides whether the principal may do the action on the resource (authorization.md §5,
 * steps 1–6). Feature `conditions` (step 8) are checked by the feature module afterwards.
 */
export function authorize(
  principal: Principal,
  action: string,
  resource: ResourceFacts = {},
): Decision {
  // 1. Unknown action.
  if (!isActionId(action)) return deny("unknown_action");
  // 2. Status.
  if (actions[action].status !== "active") return deny("action_not_active");

  // 3. Principal restriction.
  switch (principal.kind) {
    case "results_client":
      if (!RESULTS_CLIENT_ACTIONS.has(action)) return deny("principal_restricted");
      if (resource.competitionId !== principal.competitionId) return deny("out_of_scope");
      // The credential stops working as a whole (BR-AUTH-017).
      if (resource.competitionEnded !== false) return deny("competition_ended");
      return decideByRoles(action, resource, {
        roles: ["judoshiai_operator"],
        competitionIds: new Map([["judoshiai_operator", new Set([principal.competitionId])]]),
      });
    case "action_token":
      if (principal.action !== action) return deny("principal_restricted");
      return resource.recordId !== undefined && resource.recordId === principal.recordId
        ? { allowed: true, scope: "self" }
        : deny("out_of_scope");
    case "visitor":
    case "public_read_app":
    case "new_identity":
      // A New identity also has account.create, which is granted to `public`.
      return decideByRoles(action, resource, { roles: ["public"] });
    case "account":
      return decideByRoles(action, resource, accountRoles(principal), principal);
  }
}

/**
 * Whether the caller may use the operation at all, asked before `authorize`: a caller with an app key
 * gets only what is offered to outside apps, also when a visitor may do the action (BR-API-017).
 */
export function authorizeOperation(
  principal: Principal,
  operation: { readonly offeredToApps: boolean },
): { readonly allowed: true } | Extract<Decision, { allowed: false }> {
  return principal.kind === "public_read_app" && !operation.offeredToApps
    ? { allowed: false, reason: "operation_not_offered" }
    : { allowed: true };
}

export interface HeldRoles {
  roles: readonly RoleId[];
  competitionIds?: ReadonlyMap<RoleId, ReadonlySet<string>>;
  clubIds?: ReadonlyMap<RoleId, ReadonlySet<string>>;
}

export function accountRoles(principal: AccountPrincipal): HeldRoles {
  const competitionIds = new Map<RoleId, Set<string>>();
  for (const { role, competitionId } of principal.competitionRoles) {
    let ids = competitionIds.get(role);
    if (!ids) competitionIds.set(role, (ids = new Set()));
    ids.add(competitionId);
  }
  const clubIds = new Map<RoleId, Set<string>>();
  for (const { role, clubId } of principal.clubRoles) {
    let ids = clubIds.get(role);
    if (!ids) clubIds.set(role, (ids = new Set()));
    ids.add(clubId);
  }
  return {
    roles: [
      "signed_in",
      ...principal.federationRoles,
      ...competitionIds.keys(),
      ...clubIds.keys(),
      ...(principal.referee ? (["referee"] as const) : []),
    ],
    competitionIds,
    clubIds,
  };
}

function decideByRoles(
  action: ActionId,
  resource: ResourceFacts,
  held: HeldRoles,
  account?: AccountPrincipal,
): Decision {
  // 4. Roles, with inheritance. A competition or club role keeps the IDs it was held on.
  const expanded = expandRoles(held.roles);
  const grants = grantsOf(action);
  let granted = false;
  let capabilityMissing = false;
  let hasEnded = false;

  // 5–6. Scope, then capability. Any covering grant allows.
  for (const [role, scope] of grants) {
    if (!expanded.has(role)) continue;
    granted = true;
    switch (scope) {
      case "all":
        if (!account || !isDeniedToMinor(action, resource, account)) {
          return { allowed: true, scope };
        }
        capabilityMissing = true;
        break;
      case "competition": {
        const ids = held.competitionIds?.get(role);
        if (resource.competitionId !== undefined && ids?.has(resource.competitionId)) {
          if (!ENDS_WITH_COMPETITION.has(action) || resource.competitionEnded === false) {
            return { allowed: true, scope };
          }
          hasEnded = true;
        }
        break;
      }
      case "club": {
        const ids = held.clubIds?.get(role);
        if (ids && resource.clubIds?.some((id) => ids.has(id))) {
          const needs = PERSON_CAPABILITY[action];
          if (needs === undefined || CLUB_CAPABILITIES.has(needs)) return { allowed: true, scope };
          capabilityMissing = true;
        }
        break;
      }
      case "self":
        if (account && coversOnly(resource.personIds, account.personId)) {
          return { allowed: true, scope };
        }
        break;
      case "own":
        if (
          account &&
          resource.personIds?.length &&
          resource.personIds.every(
            (id) => id === account.personId || account.guardianFor?.includes(id),
          )
        ) {
          const needs = OWN_CAPABILITY[action];
          if (
            !resource.personIds.includes(account.personId) ||
            needs === undefined ||
            selfHasCapability(needs, account.age)
          ) {
            return { allowed: true, scope };
          }
          capabilityMissing = true;
        }
        break;
    }
  }
  if (!granted) return deny("not_granted");
  if (hasEnded) return deny("competition_ended");
  return deny(capabilityMissing ? "missing_capability" : "out_of_scope");
}

/** The resource is about this person and nobody else. */
function coversOnly(personIds: readonly string[] | undefined, personId: string): boolean {
  return (
    personIds !== undefined && personIds.length > 0 && personIds.every((id) => id === personId)
  );
}

function deny(reason: DenyReason): Decision {
  return { allowed: false, reason };
}
