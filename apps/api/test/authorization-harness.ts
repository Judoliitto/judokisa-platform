// Generated authorization tests for operations (permissions.yaml "Test generation",
// operations.md §6). For every route, every principal kind and every role in
// permissions.yaml, on a resource inside the role's scope, just outside it and missing:
//   - the router asks the authorization layer exactly once, for the route's x-permission;
//   - an anonymous caller of an action that needs sign-in never makes it look a record up;
//   - a missing record is answered exactly like one outside the caller's scope, so IDs cannot
//     be probed (BR-AUTH-015);
//   - a caller with an app key gets 403 `operation_not_offered` on what isn't offered to outside
//     apps, before any lookup (BR-API-017);
//   - the handler runs only when the layer allows;
//   - a denial answers 401 (signing in could help), 403 or 404, never anything else; with a
//     `viewPermission`, 403 exactly when that action covers the caller for the record.
// A list route (`list`) has no resource: for every principal, the handler runs exactly when the
// layer's list decision allows, and gets that decision's filter (authorization.md §10).
// The layer's decisions themselves are checked against permissions.yaml in packages/authz.
import assert from "node:assert/strict";
import { it } from "node:test";
import {
  authorize,
  authorizeList,
  isPublicAction,
  type ListFilter,
  roleKind,
  roles,
  type AccountPrincipal,
  type Principal,
  type ResourceFacts,
  type RoleId,
} from "@judokisa/authz";
import { testServices } from "./services.ts";
import { createApp } from "../src/app.ts";
import { API_BASE } from "../src/app.ts";
import { isOfferedToApps, type Route } from "../src/route.ts";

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
    competitionEnded: false,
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
    public_read_app: {
      kind: "public_read_app",
      appId: "0193b6e2-0000-7000-8000-0000000000f2",
      credentialId: "0193b6e2-0000-7000-8000-0000000000f4",
    },
    new_identity: { kind: "new_identity", subject: "0193b6e2-0000-7000-8000-0000000000f3" },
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

/** Sends one request to the route as the principal, on a resource with these facts. */
async function callRoute(route: Route, principal: Principal, facts: ResourceFacts | null) {
  const seen = {
    handlerRuns: 0,
    lookups: 0,
    decisions: [] as string[],
    filter: undefined as ListFilter | undefined,
  };
  const probe: Route = {
    ...route,
    ...(route.list
      ? {}
      : {
          scope: () => {
            seen.lookups++;
            return Promise.resolve(facts);
          },
        }),
    handler: ({ listFilter }) => {
      seen.handlerRuns++;
      seen.filter = listFilter;
      return Promise.resolve({ status: 200, body: {} });
    },
  };
  const app = createApp({
    routes: [probe],
    services: testServices("2026-12-01T10:00:00Z"),
    resolvePrincipal: () => Promise.resolve(principal),
    countAppRequest: () => Promise.resolve({ allowed: true }),
    logSink: () => undefined,
    onDecision: (decided) => seen.decisions.push(decided.permission),
  });
  const response = await app.request(requestFor(route));
  const body = (await response.json()) as Record<string, unknown>;
  delete body["traceId"];
  return { ...seen, status: response.status, type: response.headers.get("content-type"), body };
}

/** Registers the generated cases for each route with node:test. */
export function describeRouteAuthorization(routes: readonly Route[]): void {
  for (const route of routes) {
    for (const [principalName, principal] of Object.entries(principals())) {
      const anonymous = ["visitor", "public_read_app", "new_identity"].includes(principal.kind);
      const signInNeeded = anonymous && !isPublicAction(route.permission);

      // Refused as a whole, before the action, the body or any record is looked at (BR-API-017).
      if (principal.kind === "public_read_app" && !isOfferedToApps(route)) {
        void it(`BR-API-017: ${route.operationId} (${route.permission}): ${principalName}, not offered`, async () => {
          const got = await callRoute(route, principal, resources["inside"] ?? {});
          assert.deepEqual(got.decisions, [route.permission], "asked the layer once");
          assert.equal(got.status, 403);
          assert.equal(got.body["code"], "operation_not_offered");
          assert.equal(got.lookups, 0, "no lookup");
          assert.equal(got.handlerRuns, 0);
        });
        continue;
      }
      const deniedWith = signInNeeded ? 401 : (route.deniedStatus ?? 404);

      if (route.list) {
        void it(`${route.operationId} (${route.permission}): ${principalName}, list`, async () => {
          const got = await callRoute(route, principal, null);
          assert.deepEqual(got.decisions, [route.permission], "asked the layer once");
          const scopes = route.list === true ? undefined : route.list;
          const expected = authorizeList(principal, route.permission, scopes);
          assert.equal(got.status, expected.allowed ? 200 : deniedWith);
          assert.equal(got.handlerRuns, expected.allowed ? 1 : 0, "handler runs only when allowed");
          if (expected.allowed) assert.deepEqual(got.filter, expected.filter);
          else assert.equal(got.type, "application/problem+json");
        });
        continue;
      }

      for (const [resourceName, facts] of Object.entries(resources)) {
        void it(`${route.operationId} (${route.permission}): ${principalName}, ${resourceName} resource`, async () => {
          const got = await callRoute(route, principal, facts);
          assert.deepEqual(
            got.decisions,
            [route.permission],
            "asked the layer once, for x-permission",
          );
          assert.equal(got.lookups, signInNeeded ? 0 : 1, "no lookup before sign-in");
          const expected = authorize(principal, route.permission, facts ?? {});
          const seesRecord =
            !signInNeeded &&
            route.viewPermission !== undefined &&
            facts !== null &&
            authorize(principal, route.viewPermission, facts).allowed;
          const wanted = !expected.allowed
            ? seesRecord
              ? 403
              : deniedWith
            : facts === null && !signInNeeded
              ? 404
              : 200;
          assert.equal(got.status, wanted);
          assert.equal(got.handlerRuns, wanted === 200 ? 1 : 0, "handler runs only when allowed");
          if (wanted !== 200) assert.equal(got.type, "application/problem+json");
        });
      }

      if (authorize(principal, route.permission, resources["outside"] ?? {}).allowed) continue;
      void it(`BR-AUTH-015: ${route.operationId}: ${principalName} cannot tell a missing record from one outside their scope`, async () => {
        const missing = await callRoute(route, principal, null);
        const outside = await callRoute(route, principal, resources["outside"] ?? {});
        assert.equal(missing.status, outside.status);
        assert.deepEqual(missing.body, outside.body);
      });
    }
  }
}
