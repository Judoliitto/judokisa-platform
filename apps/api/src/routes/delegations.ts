// Who acts for whom (specs/features/delegations.md §4).
import type { AccountPrincipal, Principal } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { requireIdempotencyKey } from "../competitions/creation-http.ts";
import { requireIfMatch } from "../competitions/managed-http.ts";
import { addChild, isAdult } from "../delegations/add-child.ts";
import {
  decideDelegation,
  delegationScope,
  type Decision,
} from "../delegations/decide-delegation.ts";
import { listMyPeople } from "../delegations/list-my-people.ts";
import { listPersonDelegations } from "../delegations/list-person-delegations.ts";
import { listRequestsToDecide } from "../delegations/list-requests-to-decide.ts";
import { parseNewChild } from "../delegations/new-child-input.ts";
import { recordPersonViewed, seesAsAdministrator } from "../persons/person-viewed.ts";
import { finnishToday } from "../principal.ts";
import { problem, problemCode } from "../problem.ts";
import { requestHash } from "../request-hash.ts";
import { defineRoute, type ApiResult, type RequestContext } from "../route.ts";

/** A `/me` list is about the caller. */
const ownScope = ({ principal }: RequestContext) =>
  Promise.resolve(principal.kind === "account" ? { personIds: [principal.personId] } : null);

function account(principal: Principal): AccountPrincipal {
  if (principal.kind !== "account") throw problem(401, "unauthenticated");
  return principal;
}

/** The link or request. Someone who has nothing to do with it gets 404, as for an unknown ID. */
const decisionScope = ({ principal, params, services }: RequestContext) =>
  delegationScope(services.db, principal, params["delegationId"] ?? "", services.clock.now());

function approvalBody(body: unknown): Readonly<Record<string, unknown>> {
  if (body === undefined) return {};
  if (typeof body !== "object" || body === null || Array.isArray(body))
    throw problem(422, "validation_failed");
  if (Object.keys(body).some((key) => key !== "check" && key !== "checkNote"))
    throw problem(422, "unknown_field");
  return body as Record<string, unknown>;
}

const decide =
  (decision: Decision) =>
  async ({ principal, params, ifMatch, services, body }: RequestContext): Promise<ApiResult> => {
    const result = await decideDelegation(services, {
      principal: account(principal),
      delegationId: params["delegationId"] ?? "",
      ifMatch: requireIfMatch(ifMatch),
      decision,
      ...(decision === "approve" ? { verification: approvalBody(body) } : {}),
    });
    switch (result.outcome) {
      case "saved":
        return { body: result.delegation, headers: { etag: result.delegation.version } };
      case "not_found":
        throw problem(404, "not_found");
      case "forbidden":
        throw problem(403, "forbidden");
      case "version_mismatch":
        throw problem(412, "version_mismatch", { headers: { etag: result.etag } });
      case "validation_failed":
        throw problem(422, result.outcome, { errors: result.errors });
      case "request_not_pending":
        throw problem(409, "request_not_pending");
      case "request_expired":
        throw problem(409, "request_expired");
      case "request_pending":
        throw problem(409, "request_pending");
      case "delegation_ended":
        throw problem(409, "delegation_ended");
    }
  };

async function addChildHandler(context: RequestContext): Promise<ApiResult> {
  const { body, services, idempotencyKey } = context;
  const principal = account(context.principal);
  const key = requireIdempotencyKey(idempotencyKey);
  if (!isAdult(principal.age)) throw problem(422, "delegate_too_young");
  const child = parseNewChild(body, finnishToday(services.clock.now()));
  const result = await addChild(services, {
    principal,
    child,
    save: { key, requestHash: requestHash(body) },
  });
  switch (result.outcome) {
    case "created":
    case "requested":
      return { status: 201, body: result };
    case "delegate_too_young":
      throw problem(422, "delegate_too_young");
    case "club_not_approved":
      throw problem(422, "validation_failed", {
        errors: [{ pointer: "/clubId", code: problemCode("club_not_approved") }],
      });
    case "child_not_minor":
      throw problem(422, "child_not_minor");
    case "match_unclear":
      throw problem(409, "match_unclear");
    case "already_guardian":
      throw problem(409, "already_guardian");
    case "idempotency_key_reused":
      throw problem(409, "idempotency_key_reused");
    case "delegation_ended":
      throw problem(409, "delegation_ended");
  }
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
    operationId: "addChild",
    method: "post",
    path: "/me/people",
    permission: "delegation.request",
    // Every signed-in caller; the age rules and the matching are in the handler.
    handler: addChildHandler,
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
    handler: async ({ principal, params, services }) => {
      const caller = account(principal);
      const personId = params["personId"] ?? "";
      const now = services.clock.now();
      const body = await listPersonDelegations(services.db, caller, personId, now);
      // Who a child's guardians are is among the details of the person's page (BR-ADM-004).
      if (seesAsAdministrator(caller, personId))
        await recordPersonViewed(services, caller, personId);
      return { body };
    },
  }),
  defineRoute({
    operationId: "approveDelegationRequest",
    method: "post",
    path: "/delegations/{delegationId}/approve",
    permission: "delegation.manage",
    scope: decisionScope,
    handler: decide("approve"),
  }),
  defineRoute({
    operationId: "rejectDelegationRequest",
    method: "post",
    path: "/delegations/{delegationId}/reject",
    permission: "delegation.manage",
    scope: decisionScope,
    handler: decide("reject"),
  }),
  defineRoute({
    operationId: "revokeDelegation",
    method: "post",
    path: "/delegations/{delegationId}/revoke",
    permission: "delegation.manage",
    scope: decisionScope,
    handler: decide("end"),
  }),
];
