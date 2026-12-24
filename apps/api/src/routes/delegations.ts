// Who acts for whom (specs/features/delegations.md §4).
import type { AccountPrincipal, Principal } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { listMyPeople } from "../delegations/list-my-people.ts";
import { listPersonDelegations } from "../delegations/list-person-delegations.ts";
import { listRequestsToDecide } from "../delegations/list-requests-to-decide.ts";
import { problem } from "../problem.ts";
import { defineRoute, type RequestContext } from "../route.ts";

/** A `/me` list is about the caller. */
const ownScope = ({ principal }: RequestContext) =>
  Promise.resolve(principal.kind === "account" ? { personIds: [principal.personId] } : null);

function account(principal: Principal): AccountPrincipal {
  if (principal.kind !== "account") throw problem(401, "unauthenticated");
  return principal;
}

export const delegationRoutes = [
  defineRoute({
    operationId: "listMyPeople",
    method: "get",
    path: "/me/people",
    permission: "delegation.manage",
    cache: "private",
    scope: ownScope,
    handler: async ({ principal, services }) => ({
      body: await listMyPeople(services.db, account(principal), services.clock.now()),
    }),
  }),
  defineRoute({
    operationId: "listDelegationRequestsToDecide",
    method: "get",
    path: "/me/delegation-requests",
    permission: "delegation.manage",
    cache: "private",
    scope: ownScope,
    handler: async ({ principal, services }) => ({
      body: {
        items: await listRequestsToDecide(services.db, account(principal), services.clock.now()),
      },
    }),
  }),
  defineRoute({
    operationId: "listPersonDelegations",
    method: "get",
    path: "/persons/{personId}/delegations",
    permission: "delegation.manage",
    cache: "private",
    // About the person: themselves, their guardians and Administrators. Others get 404.
    scope: async ({ params, services }) => {
      const personId = params["personId"] ?? "";
      if (!isUuidV7(personId)) return null;
      const { rows } = await services.db.query("SELECT 1 FROM persons WHERE id = $1", [personId]);
      return rows.length ? { personIds: [personId] } : null;
    },
    handler: async ({ principal, params, services }) => ({
      body: await listPersonDelegations(
        services.db,
        account(principal),
        params["personId"] ?? "",
        services.clock.now(),
      ),
    }),
  }),
];
