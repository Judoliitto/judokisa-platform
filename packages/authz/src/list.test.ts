// Generated list-authorization tests (authorization.md §10, BR-AUTH-016), from
// specs/permissions.yaml itself. For every active action and every role, a list covers:
//   granted `all`: every record;
//   granted `competition`: only the competitions where the role is held;
//   granted `own` or `self`: only records about the caller and, with `own`, their children;
//   granted `club`: only records about someone in the scope of the clubs where the role is held;
//   not granted: nothing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";
import { authorize, authorizeList, type AccountPrincipal, type Principal } from "./index.ts";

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

const COMPETITION_A = "0193b6e2-0000-7000-8000-00000000000a";
const COMPETITION_B = "0193b6e2-0000-7000-8000-00000000000b";
const CLUB_A = "0193b6e2-0000-7000-8000-0000000000c1";
const CLUB_B = "0193b6e2-0000-7000-8000-0000000000c2";
const SELF = "0193b6e2-0000-7000-8000-0000000000e1";
const CHILD = "0193b6e2-0000-7000-8000-0000000000e2";
const OTHER = "0193b6e2-0000-7000-8000-0000000000e3";
const account: AccountPrincipal = {
  kind: "account",
  accountId: "0193b6e2-0000-7000-8000-0000000000a1",
  personId: SELF,
  federationRoles: [],
  competitionRoles: [],
  clubRoles: [],
  referee: false,
  age: 30,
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

/** Holds exactly this role, on competitions A and B or club A where it applies. */
function principalWith(role: string): Principal {
  switch (matrix.roles[role]?.kind) {
    case "baseline":
      return role === "public" ? { kind: "visitor" } : account;
    case "attribute":
      return { ...account, referee: true };
    case "federation":
      return { ...account, federationRoles: [role as AccountPrincipal["federationRoles"][number]] };
    case "competition": {
      const held = role as AccountPrincipal["competitionRoles"][number]["role"];
      return {
        ...account,
        competitionRoles: [
          { role: held, competitionId: COMPETITION_B },
          { role: held, competitionId: COMPETITION_A },
        ],
      };
    }
    case "club":
      return {
        ...account,
        clubRoles: [
          { role: role as AccountPrincipal["clubRoles"][number]["role"], clubId: CLUB_A },
        ],
      };
    default:
      throw new Error(`unknown role ${role}`);
  }
}

describe("generated list authorization from permissions.yaml", () => {
  for (const action of matrix.actions) {
    const active = (action.status ?? "active") === "active";
    for (const role of Object.keys(matrix.roles)) {
      const scopes = [...expand(role)]
        .map((r) => action.grants?.[r])
        .filter((s): s is string => s !== undefined);
      it(`${action.id}: ${role} (${active ? scopes.join("+") || "not granted" : "inactive"})`, () => {
        const decision = authorizeList(principalWith(role), action.id);
        if (!active) {
          assert.deepEqual(decision, { allowed: false, reason: "action_not_active" });
        } else if (scopes.includes("all")) {
          assert.deepEqual(decision, { allowed: true, filter: { all: true } });
        } else {
          const has = (...wanted: string[]) => wanted.some((scope) => scopes.includes(scope));
          // An `own` or `club` grant may still lack a capability (authorization.md §6.3).
          const covers = (facts: { personIds: string[]; clubIds?: string[] }) =>
            authorize(principalWith(role), action.id, facts).allowed;
          const competitionIds = has("competition") ? [COMPETITION_A, COMPETITION_B] : [];
          const personIds = has("own", "self") && covers({ personIds: [SELF] }) ? [SELF] : [];
          const clubIds =
            has("club") && covers({ personIds: [OTHER], clubIds: [CLUB_A] }) ? [CLUB_A] : [];
          if (competitionIds.length || personIds.length || clubIds.length)
            assert.deepEqual(decision, {
              allowed: true,
              filter: { all: false, competitionIds, personIds, clubIds },
            });
          else assert.equal(decision.allowed, false);
        }
      });
    }
  }
});

describe("list authorization invariants", () => {
  it("a results client or action token never lists", () => {
    const confined: Principal[] = [
      {
        kind: "results_client",
        appId: "0193b6e2-0000-7000-8000-0000000000f1",
        competitionId: COMPETITION_A,
      },
      {
        kind: "action_token",
        action: "competition.view_manage",
        recordId: COMPETITION_A,
      },
    ];
    for (const principal of confined) {
      assert.deepEqual(authorizeList(principal, "competition.view_manage"), {
        allowed: false,
        reason: "principal_restricted",
      });
    }
  });

  it("an unknown action lists nothing", () => {
    assert.deepEqual(authorizeList(account, "competition.do_anything"), {
      allowed: false,
      reason: "unknown_action",
    });
  });

  it("a competition role covers only its own competitions, roles not granted add none", () => {
    const leena: AccountPrincipal = {
      ...account,
      competitionRoles: [
        { role: "competition_manager", competitionId: COMPETITION_A },
        // Not granted competition.edit_settings: adds nothing.
        { role: "video_operator", competitionId: COMPETITION_B },
      ],
    };
    assert.deepEqual(authorizeList(leena, "competition.edit_settings"), {
      allowed: true,
      filter: { all: false, competitionIds: [COMPETITION_A], personIds: [], clubIds: [] },
    });
  });

  it("BR-AUTH-016: a guardian's list covers their children, and a list may count only some scopes", () => {
    const parent: AccountPrincipal = {
      ...account,
      federationRoles: ["administrator"],
      competitionRoles: [{ role: "competition_manager", competitionId: COMPETITION_A }],
      clubRoles: [{ role: "club_representative", clubId: CLUB_B }],
      guardianFor: [CHILD],
    };
    assert.deepEqual(authorizeList(parent, "registration.view"), {
      allowed: true,
      filter: { all: true },
    });
    assert.deepEqual(authorizeList(parent, "registration.view", ["own", "club"]), {
      allowed: true,
      filter: { all: false, competitionIds: [], personIds: [SELF, CHILD], clubIds: [CLUB_B] },
    });
    assert.deepEqual(authorizeList({ kind: "visitor" }, "registration.view", ["own", "club"]), {
      allowed: false,
      reason: "not_granted",
    });
  });
});
