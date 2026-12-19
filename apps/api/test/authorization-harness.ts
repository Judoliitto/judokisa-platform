// Generated authorization tests for operations (permissions.yaml "Test generation",
// operations.md §6). For every route, every principal kind and every role in
// permissions.yaml, on a resource inside the role's scope, just outside it and missing:
//   - the router asks the authorization layer exactly once, for the route's x-permission;
//   - the handler runs only when the layer allows;
//   - a denial answers 401 (signing in could help), 403 or 404, never anything else.
// The layer's decisions themselves are checked against permissions.yaml in packages/authz.
import assert from "node:assert/strict";
import { it } from "node:test";
import {
  authorize,
  isPublicAction,
  roleKind,
  roles,
  type AccountPrincipal,
  type Principal,
  type ResourceFacts,
  type RoleId,
} from "@judokisa/authz";
import { testClock } from "@judokisa/db";
import { createApp } from "../src/app.ts";
import { API_BASE } from "../src/app.ts";
import type { Route } from "../src/route.ts";

const COMPETITION_A = "0193b6e2-0000-7000-8000-00000000000a";
const COMPETITION_B = "0193b6e2-0000-7000-8000-00000000000b";
const CLUB_A = "0193b6e2-0000-7000-8000-0000000000c1";
const CLUB_B = "0193b6e2-0000-7000-8000-0000000000c2";
const PERSON_SELF = "0193b6e2-0000-7000-8000-0000000000e1";
const PERSON_OTHER = "0193b6e2-0000-7000-8000-0000000000e2";
const RECORD_A = "0193b6e2-0000-7000-8000-0000000000d1";
const RECORD_B = "0193b6e2-0000-7000-8000-0000000000d2";
const PATH_ID = "0193b6e2-0000-7000-8000-0000000000ff";

const resources: Record<string, ResourceFacts | null> = {
  inside: {
    competitionId: COMPETITION_A,
    clubIds: [CLUB_A],
    personIds: [PERSON_SELF],
    recordId: RECORD_A,
  },
  outside: {
    competitionId: COMPETITION_B,
    clubIds: [CLUB_B],
    personIds: [PERSON_OTHER],
    recordId: RECORD_B,
  },
  missing: null,
};

/** A principal for each kind of caller, and an account for each role, on competition A and club A. */
export function principals(): Record<string, Principal> {
  const account: AccountPrincipal = {
    kind: "account",
    accountId: "0193b6e2-0000-7000-8000-0000000000a1",
    personId: PERSON_SELF,
    federationRoles: [],
    competitionRoles: [],
    clubRoles: [],
    referee: false,
    age: 30,
  };
  const result: Record<string, Principal> = {
    visitor: { kind: "visitor" },
    public_read_app: { kind: "public_read_app", appId: "0193b6e2-0000-7000-8000-0000000000f2" },
    new_identity: { kind: "new_identity" },
    results_client: {
      kind: "results_client",
      appId: "0193b6e2-0000-7000-8000-0000000000f1",
      competitionId: COMPETITION_A,
    },
    action_token: {
      kind: "action_token",
      action: "referee_invitation.respond",
      recordId: RECORD_A,
    },
    "account minor": { ...account, age: 12 },
  };
  for (const role of Object.keys(roles) as RoleId[]) {
    const key = `account ${role}`;
    switch (roleKind(role)) {
      case "baseline":
        if (role !== "public") result[key] = account;
        break;
      case "attribute":
        result[key] = { ...account, referee: true };
        break;
      case "federation":
        result[key] = {
          ...account,
          federationRoles: [role as AccountPrincipal["federationRoles"][number]],
        };
        break;
      case "competition":
        result[key] = {
          ...account,
          competitionRoles: [
            {
              role: role as AccountPrincipal["competitionRoles"][number]["role"],
              competitionId: COMPETITION_A,
            },
          ],
        };
        break;
      case "club":
        result[key] = {
          ...account,
          clubRoles: [
            { role: role as AccountPrincipal["clubRoles"][number]["role"], clubId: CLUB_A },
          ],
        };
        break;
    }
  }
  return result;
}

function requestFor(route: Route): Request {
  const path = route.path.replace(/\{[A-Za-z0-9]+\}/g, PATH_ID);
  const init: RequestInit = { method: route.method.toUpperCase() };
  if (route.method !== "get") {
    init.body = "{}";
    init.headers = { "content-type": "application/json" };
  }
  return new Request(`http://localhost${API_BASE}${path}`, init);
}

/** Registers the generated cases for each route with node:test. */
export function describeRouteAuthorization(routes: readonly Route[]): void {
  for (const route of routes) {
    for (const [principalName, principal] of Object.entries(principals())) {
      for (const [resourceName, facts] of Object.entries(resources)) {
        void it(`${route.operationId} (${route.permission}): ${principalName}, ${resourceName} resource`, async () => {
          let handlerRuns = 0;
          const decisions: string[] = [];
          const probe: Route = {
            ...route,
            scope: () => Promise.resolve(facts),
            handler: () => {
              handlerRuns++;
              return Promise.resolve({ status: 200, body: {} });
            },
          };
          const app = createApp({
            routes: [probe],
            services: { clock: testClock(new Date("2026-12-01T10:00:00Z")) },
            resolvePrincipal: () => Promise.resolve(principal),
            logSink: () => undefined,
            onDecision: (decided) => decisions.push(decided.permission),
          });
          const response = await app.request(requestFor(route));

          if (facts === null) {
            assert.equal(response.status, 404);
            assert.equal(handlerRuns, 0);
            assert.deepEqual(decisions, []);
            return;
          }
          assert.deepEqual(decisions, [route.permission], "asked the layer once, for x-permission");
          const expected = authorize(principal, route.permission, facts);
          assert.equal(handlerRuns, expected.allowed ? 1 : 0, "handler runs only when allowed");
          if (expected.allowed) {
            assert.equal(response.status, 200);
            return;
          }
          const anonymous = ["visitor", "public_read_app", "new_identity"].includes(principal.kind);
          const wanted =
            anonymous && !isPublicAction(route.permission) ? 401 : (route.deniedStatus ?? 404);
          assert.equal(response.status, wanted);
          assert.equal(response.headers.get("content-type"), "application/problem+json");
        });
      }
    }
  }
}
