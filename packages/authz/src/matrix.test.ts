// Generated authorization tests (permissions.yaml "Test generation", operations.md §6).
// The cases are built from specs/permissions.yaml itself, not from the generated module, so
// a generator bug or a hand-edited generated file fails here too.
//
// For every active action and every role (after inheritance):
//   granted `all`: allowed on any resource;
//   granted a scope: allowed inside it, denied just outside (another competition, club, person);
//   not granted (including `open` cells): denied even on a resource inside every scope.
// on_hold and legacy actions are denied to every role.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";
import {
  authorize,
  canViewContact,
  editRights,
  entryRights,
  hasPersonCapability,
  isCompetitionRole,
  isFederationRole,
  mayExceedCapacity,
  type AccountPrincipal,
  type Principal,
  type ResourceFacts,
} from "./index.ts";

interface YamlRole {
  kind: string;
  inherits?: string[];
}
interface YamlAction {
  id: string;
  status?: string;
  grants?: Record<string, string>;
}
const matrix = parse(
  readFileSync(new URL("../../../specs/permissions.yaml", import.meta.url), "utf8"),
) as { roles: Record<string, YamlRole>; actions: YamlAction[] };

// Sample-data style fixed IDs (UUIDv7 shape); no person data is needed for these checks.
const COMPETITION_A = "0193b6e2-0000-7000-8000-00000000000a";
const COMPETITION_B = "0193b6e2-0000-7000-8000-00000000000b";
const CLUB_A = "0193b6e2-0000-7000-8000-0000000000c1";
const CLUB_B = "0193b6e2-0000-7000-8000-0000000000c2";
const PERSON_SELF = "0193b6e2-0000-7000-8000-0000000000e1";
const PERSON_OTHER = "0193b6e2-0000-7000-8000-0000000000e2";
const ACCOUNT = "0193b6e2-0000-7000-8000-0000000000a1";

const inside: ResourceFacts = {
  competitionId: COMPETITION_A,
  clubIds: [CLUB_A],
  personIds: [PERSON_SELF],
  competitionEnded: false,
};
const outside: ResourceFacts = {
  competitionId: COMPETITION_B,
  clubIds: [CLUB_B],
  personIds: [PERSON_OTHER],
};

function expand(role: string): Set<string> {
  const result = new Set<string>();
  const queue = [role];
  for (let r = queue.pop(); r !== undefined; r = queue.pop()) {
    if (result.has(r)) continue;
    result.add(r);
    queue.push(...(matrix.roles[r]?.inherits ?? []));
  }
  return result;
}

/** A principal that holds exactly this role, on competition A or club A where it applies. */
function principalWith(role: string): Principal {
  if (role === "public") return { kind: "visitor" };
  const base: AccountPrincipal = {
    kind: "account",
    accountId: ACCOUNT,
    personId: PERSON_SELF,
    federationRoles: [],
    competitionRoles: [],
    clubRoles: [],
    referee: false,
    age: 30,
  };
  switch (matrix.roles[role]?.kind) {
    case "baseline":
      return base;
    case "attribute":
      return { ...base, referee: true };
    case "federation":
      return { ...base, federationRoles: [role as AccountPrincipal["federationRoles"][number]] };
    case "competition":
      return {
        ...base,
        competitionRoles: [
          {
            role: role as AccountPrincipal["competitionRoles"][number]["role"],
            competitionId: COMPETITION_A,
          },
        ],
      };
    case "club":
      return {
        ...base,
        clubRoles: [
          { role: role as AccountPrincipal["clubRoles"][number]["role"], clubId: CLUB_A },
        ],
      };
    default:
      throw new Error(`unknown role ${role}`);
  }
}

/**
 * §6.2 capabilities, for scoped grants whose relationship lacks the capability the action
 * needs: a Club Representative never has edit_contact, so `profile.edit` with club scope
 * would be denied. An adult athlete (age 30 above) has every capability the matrix asks for,
 * except `add_guardian`: nobody invites themselves to their own login.
 */
const CLUB_DENIED_ACTIONS = new Set(["profile.edit"]);
const SELF_DENIED_ACTIONS = new Set(["claim_invitation.create"]);

const roleIds = Object.keys(matrix.roles);

describe("generated authorization tests from permissions.yaml", () => {
  it("covers every action and role in the matrix", () => {
    assert.ok(matrix.actions.length > 0);
    assert.ok(roleIds.includes("public") && roleIds.includes("signed_in"));
  });

  for (const action of matrix.actions) {
    const status = action.status ?? "active";
    describe(action.id, () => {
      for (const role of roleIds) {
        const principal = principalWith(role);
        if (status !== "active") {
          it(`${role}: denied (${status})`, () => {
            assert.equal(authorize(principal, action.id, inside).allowed, false);
            assert.equal(authorize(principal, action.id, outside).allowed, false);
          });
          continue;
        }
        const scopes = [...expand(role)]
          .map((r) => action.grants?.[r])
          .filter((s): s is string => s !== undefined);
        if (scopes.length === 0) {
          it(`${role}: not granted, denied`, () => {
            const decision = authorize(principal, action.id, inside);
            assert.deepEqual(decision, { allowed: false, reason: "not_granted" });
          });
          continue;
        }
        if (scopes.includes("all")) {
          it(`${role}: all, allowed anywhere`, () => {
            assert.equal(authorize(principal, action.id, inside).allowed, true);
            assert.equal(authorize(principal, action.id, outside).allowed, true);
            assert.equal(authorize(principal, action.id, {}).allowed, true);
          });
          continue;
        }
        const coverable = scopes.filter(
          (s) =>
            !(s === "club" && CLUB_DENIED_ACTIONS.has(action.id)) &&
            !(s === "own" && SELF_DENIED_ACTIONS.has(action.id)),
        );
        it(`${role}: ${scopes.join("+")}, ${coverable.length > 0 ? "allowed inside" : "missing capability"}, denied outside`, () => {
          assert.equal(authorize(principal, action.id, inside).allowed, coverable.length > 0);
          assert.equal(authorize(principal, action.id, outside).allowed, false);
          assert.equal(authorize(principal, action.id, {}).allowed, false);
        });
      }
    });
  }
});

describe("invariants", () => {
  it("AC-AUTH-007: only an Administrator, Commission and a Competition Organizer create competitions", () => {
    for (const action of ["competition.create", "competition.create_kv"])
      assert.deepEqual(
        roleIds.filter((role) => authorize(principalWith(role), action, inside).allowed),
        ["administrator", "commission", "competition_organizer"],
        action,
      );
  });

  it("a stored role is known only as its own kind, and a name of every object is not one", () => {
    for (const role of roleIds) {
      assert.equal(isFederationRole(role), matrix.roles[role]?.kind === "federation", role);
      assert.equal(isCompetitionRole(role), matrix.roles[role]?.kind === "competition", role);
    }
    for (const role of ["coordinator", "course_instructor", "content_editor", "toString", ""]) {
      assert.equal(isFederationRole(role), false, role);
      assert.equal(isCompetitionRole(role), false, role);
    }
  });

  it("a Maintainer gets nothing beyond a signed-in user", () => {
    for (const { id } of matrix.actions)
      assert.deepEqual(
        authorize(principalWith("maintainer"), id, inside),
        authorize(principalWith("signed_in"), id, inside),
        id,
      );
  });

  it("an unknown action is denied to everyone", () => {
    for (const role of roleIds) {
      assert.deepEqual(authorize(principalWith(role), "competition.do_anything", inside), {
        allowed: false,
        reason: "unknown_action",
      });
    }
  });

  it("a competition role on competition A grants nothing on competition B", () => {
    for (const action of matrix.actions) {
      for (const [role, scope] of Object.entries(action.grants ?? {})) {
        if (scope !== "competition") continue;
        const decision = authorize(principalWith(role), action.id, {
          competitionId: COMPETITION_B,
        });
        assert.equal(decision.allowed, false, `${role} ${action.id}`);
      }
    }
  });

  it("an account holding every role still cannot use an on_hold or legacy action", () => {
    const everything: AccountPrincipal = {
      kind: "account",
      accountId: ACCOUNT,
      personId: PERSON_SELF,
      federationRoles: roleIds.filter(
        (r) => matrix.roles[r]?.kind === "federation",
      ) as AccountPrincipal["federationRoles"][number][],
      competitionRoles: [],
      clubRoles: [],
      referee: true,
      age: 30,
    };
    for (const action of matrix.actions.filter((a) => (a.status ?? "active") !== "active")) {
      assert.deepEqual(authorize(everything, action.id, inside), {
        allowed: false,
        reason: "action_not_active",
      });
    }
  });
});

describe("scopes over several persons (authorization.md §5, §6)", () => {
  const PERSON_CHILD = "0193b6e2-0000-7000-8000-0000000000e3";
  const signedIn = principalWith("signed_in") as AccountPrincipal;
  const guardian: AccountPrincipal = { ...signedIn, guardianFor: [PERSON_CHILD] };
  const may = (principal: Principal, action: string, personIds: string[]) =>
    authorize(principal, action, { personIds }).allowed;

  it("own covers the caller and the children they act for, and nobody else", () => {
    assert.equal(may(guardian, "person.view", [PERSON_CHILD]), true);
    assert.equal(may(guardian, "person.view", [PERSON_SELF, PERSON_CHILD]), true);
    assert.equal(may(guardian, "person.view", [PERSON_OTHER]), false);
    assert.equal(may(signedIn, "person.view", [PERSON_CHILD]), false);
  });

  it("one person outside the scope denies the whole resource", () => {
    assert.equal(may(guardian, "person.view", [PERSON_CHILD, PERSON_OTHER]), false);
    assert.equal(may(guardian, "person.view", [PERSON_SELF, PERSON_OTHER]), false);
    assert.equal(may(guardian, "account.manage", [PERSON_SELF, PERSON_OTHER]), false);
  });

  it("self never covers a child the caller acts for", () => {
    assert.equal(may(guardian, "account.manage", [PERSON_SELF]), true);
    assert.equal(may(guardian, "account.manage", [PERSON_CHILD]), false);
    assert.equal(may(guardian, "account.manage", [PERSON_SELF, PERSON_CHILD]), false);
  });
});

describe("principal restrictions (authorization.md §3)", () => {
  const resultsClient: Principal = {
    kind: "results_client",
    appId: "0193b6e2-0000-7000-8000-0000000000f1",
    competitionId: COMPETITION_A,
  };

  it("a results client uploads results only for its own competition", () => {
    const may = (competitionId: string) =>
      authorize(resultsClient, "results.upload", { competitionId, competitionEnded: false });
    assert.equal(may(COMPETITION_A).allowed, true);
    assert.equal(may(COMPETITION_B).allowed, false);
  });

  it("BR-AUTH-017: uploading ends with the competition, but not for Administrators", () => {
    const decide = (principal: Principal, action: string, competitionEnded?: boolean) => {
      const decision = authorize(principal, action, {
        competitionId: COMPETITION_A,
        ...(competitionEnded === undefined ? {} : { competitionEnded }),
      });
      return decision.allowed || decision.reason;
    };
    const uploaders = (["competition_manager", "judoshiai_operator"] as const).map(principalWith);
    for (const uploader of uploaders) assert.equal(decide(uploader, "results.upload", false), true);
    assert.equal(
      decide(principalWith("competition_responsible"), "results.upload", false),
      "not_granted",
    );
    // Unknown is never read as "not ended".
    for (const ended of [true, undefined]) {
      for (const uploader of uploaders) {
        assert.equal(decide(uploader, "results.upload", ended), "competition_ended");
        assert.equal(decide(uploader, "results.view_upload_status", ended), true);
      }
      assert.equal(decide(principalWith("administrator"), "results.upload", ended), true);
      for (const action of ["results.upload", "results.view_upload_status"]) {
        assert.equal(decide(resultsClient, action, ended), "competition_ended");
      }
    }
  });

  it("a results client can do nothing else, not even public reads", () => {
    for (const action of matrix.actions) {
      if ((action.status ?? "active") !== "active") continue;
      if (action.id === "results.upload" || action.id === "results.view_upload_status") continue;
      assert.deepEqual(authorize(resultsClient, action.id, inside), {
        allowed: false,
        reason: "principal_restricted",
      });
    }
  });

  it("an action token allows only its one action on its one record", () => {
    const record = "0193b6e2-0000-7000-8000-0000000000d1";
    const token: Principal = {
      kind: "action_token",
      action: "referee_invitation.respond",
      recordId: record,
    };
    assert.equal(
      authorize(token, "referee_invitation.respond", { recordId: record }).allowed,
      true,
    );
    assert.equal(
      authorize(token, "referee_invitation.respond", { recordId: PERSON_OTHER }).allowed,
      false,
    );
    assert.equal(authorize(token, "competition.view_public", {}).allowed, false);
  });

  it("contact details are for the person, their guardians and Administrators only (§8)", () => {
    const signedIn = principalWith("signed_in") as AccountPrincipal;
    assert.equal(canViewContact(signedIn, PERSON_SELF), true);
    assert.equal(canViewContact({ ...signedIn, guardianFor: [PERSON_OTHER] }, PERSON_OTHER), true);
    assert.equal(canViewContact({ kind: "visitor" }, PERSON_OTHER), false);
    for (const role of Object.keys(matrix.roles).filter((each) => each !== "public")) {
      assert.equal(
        canViewContact(principalWith(role), PERSON_OTHER),
        role === "administrator",
        role,
      );
    }
  });

  it("BR-REC-010: picture and visibility need 13 years, a guardian or an Administrator", () => {
    const signedIn = principalWith("signed_in") as AccountPrincipal;
    const may = (principal: Principal, personId = PERSON_SELF) =>
      hasPersonCapability(principal, "edit_public_profile", personId);
    for (const [age, expected] of [
      [null, false],
      [12, false],
      [13, true],
      [30, true],
    ] as const)
      assert.equal(may({ ...signedIn, age }), expected, String(age));
    assert.equal(may({ ...signedIn, guardianFor: [PERSON_OTHER] }, PERSON_OTHER), true);
    for (const role of roleIds)
      assert.equal(may(principalWith(role), PERSON_OTHER), role === "administrator", role);
  });

  it("rights over a competition's entries follow the matrix on that competition only", () => {
    const parts = {
      canView: "registration.view_all",
      canEdit: "registration.edit",
      canPromote: "registration.manage_waitlist",
      // Not an action of its own: whoever sets the capacity may go over it (BR-REG-107).
      canExceedCapacity: "competition.edit_settings",
    };
    for (const role of roleIds) {
      // `own` and `club` grants are about single entries, not every entry of the competition.
      const expected = (scopes: string[]) =>
        Object.fromEntries(
          Object.entries(parts).map(([part, id]) => {
            const grants = matrix.actions.find((action) => action.id === id)?.grants ?? {};
            return [part, [...expand(role)].some((r) => scopes.includes(grants[r] ?? ""))];
          }),
        );
      const principal = principalWith(role);
      assert.deepEqual(
        entryRights(principal, COMPETITION_A),
        expected(["all", "competition"]),
        role,
      );
      assert.deepEqual(entryRights(principal, COMPETITION_B), expected(["all"]), role);
    }
  });

  it("rights to edit a competition follow the matrix on that competition only (BR-CMP-007, BR-CMP-014)", () => {
    for (const role of roleIds) {
      const granted = (id: string, scopes: string[]) => {
        const grants = matrix.actions.find((action) => action.id === id)?.grants ?? {};
        return [...expand(role)].some((r) => scopes.includes(grants[r] ?? ""));
      };
      const expected = (scopes: string[]) => ({
        canEditSettings: granted("competition.edit_settings", scopes),
        canEditLogistics: granted("competition.edit_logistics", scopes),
        canEditVideo: granted("video.manage", scopes),
        // The level is a setting, so changing it to or from KV needs both.
        canChangeKvLevel:
          granted("competition.edit_settings", scopes) && granted("competition.create_kv", scopes),
        canChangeStatus: granted("competition.change_status", scopes),
      });
      const principal = principalWith(role);
      assert.deepEqual(
        editRights(principal, COMPETITION_A),
        expected(["all", "competition"]),
        role,
      );
      assert.deepEqual(editRights(principal, COMPETITION_B), expected(["all"]), role);
    }
  });

  it("each role edits its own parts of a competition (BR-CMP-007, BR-CMP-014)", () => {
    const rights = (principal: Principal) =>
      Object.entries(editRights(principal, COMPETITION_A))
        .filter(([, may]) => may)
        .map(([part]) => part);
    const settings = ["canEditSettings", "canEditLogistics", "canEditVideo"];
    const expected: Record<string, string[]> = {
      administrator: [...settings, "canChangeKvLevel", "canChangeStatus"],
      competition_manager: [...settings, "canChangeStatus"],
      competition_responsible: ["canEditLogistics", "canEditVideo"],
      video_operator: ["canEditVideo"],
    };
    for (const role of roleIds) {
      assert.deepEqual(rights(principalWith(role)), expected[role] ?? [], role);
    }
    // Changing to or from KV takes both managing the competition and a role that creates KV ones.
    for (const role of ["commission", "competition_organizer"] as const) {
      const both = {
        ...(principalWith("competition_manager") as AccountPrincipal),
        federationRoles: [role],
      };
      assert.equal(editRights(both, COMPETITION_A).canChangeKvLevel, true, role);
      assert.equal(editRights(both, COMPETITION_B).canChangeKvLevel, false, role);
    }
  });

  it("BR-REG-107: only Competition Managers and Administrators go over capacity", () => {
    for (const role of roleIds) {
      const principal = principalWith(role);
      const everywhere = role === "administrator";
      const own = everywhere || role === "competition_manager";
      assert.equal(mayExceedCapacity(principal, COMPETITION_A), own, role);
      assert.equal(mayExceedCapacity(principal, COMPETITION_B), everywhere, role);
    }
  });

  it("Q225: what a Competition Responsible is still refused on their own competition", () => {
    for (const action of [
      "registration.remove",
      "registration.analyze",
      "registration.set_open_state",
      "competitor_license.mark_checked",
      "competition.edit_settings",
      "competition.change_status",
      "competition_staff.assign",
      "results.upload",
    ])
      assert.deepEqual(
        authorize(principalWith("competition_responsible"), action, inside),
        { allowed: false, reason: "not_granted" },
        action,
      );
  });

  it("a teen cannot manage their own club memberships before 13, and can at 13", () => {
    const teen = (age: number | null): Principal => ({
      ...(principalWith("signed_in") as AccountPrincipal),
      age,
    });
    const own: ResourceFacts = { personIds: [PERSON_SELF] };
    assert.equal(authorize(teen(12), "club_membership.manage", own).allowed, false);
    assert.equal(authorize(teen(null), "club_membership.manage", own).allowed, false);
    assert.equal(authorize(teen(13), "club_membership.manage", own).allowed, true);
  });
});
