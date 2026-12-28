// Federation roles and account status, for Administrators (features/admin.md §4). An unknown
// account answers 404 to them only: anyone else gets 403 before it is looked up (AC-ADM-003).
import type { AccountPrincipal } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { logId } from "@judokisa/log";
import { problem } from "../problem.ts";
import { defineRoute, type ApiResult, type RequestContext } from "../route.ts";
import { changeAccountStatus } from "../users/account-status.ts";
import type { AdministerResult } from "../users/administer-account.ts";
import { federationRole, parseNoBody, parseReason, parseRole } from "../users/administer-input.ts";
import { grantFederationRole, removeFederationRole } from "../users/federation-roles.ts";

function callerOf({ principal }: RequestContext): AccountPrincipal {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  return principal;
}

/** The account ID in the path as the database spells it; a UUID may be sent in upper case. */
function accountIdOf({ params }: RequestContext): string {
  const accountId = params["accountId"]?.toLowerCase() ?? "";
  if (!isUuidV7(accountId)) throw problem(404, "not_found");
  return accountId;
}

function answer(result: AdministerResult): ApiResult {
  switch (result.outcome) {
    case "unauthenticated":
      throw problem(401, "unauthenticated");
    case "forbidden":
      throw problem(403, "forbidden");
    case "not_found":
      throw problem(404, "not_found");
    case "last_administrator":
      throw problem(409, "last_administrator");
    case "account_not_active":
      throw problem(409, "account_not_active");
    case "own_administrator_role":
      throw problem(409, "own_administrator_role");
    case "own_account":
      throw problem(409, "own_account");
    case "done":
      return { body: result.account };
  }
}

export const accountAdministrationRoutes = [
  defineRoute({
    operationId: "grantFederationRole",
    method: "post",
    path: "/accounts/{accountId}/federation-roles",
    permission: "user.manage",
    deniedStatus: 403,
    handler: async (context) => {
      const accountId = accountIdOf(context);
      const role = parseRole(context.body);
      const caller = callerOf(context);
      const answered = answer(await grantFederationRole(context.services, caller, accountId, role));
      context.log.info("federation_role.granted", { accountId: logId(accountId) });
      return answered;
    },
  }),
  defineRoute({
    operationId: "removeFederationRole",
    method: "post",
    path: "/accounts/{accountId}/federation-roles/{role}/remove",
    permission: "user.manage",
    deniedStatus: 403,
    handler: async (context) => {
      const accountId = accountIdOf(context);
      const role = federationRole(context.params["role"]);
      if (!role) throw problem(404, "not_found");
      parseNoBody(context.body);
      const caller = callerOf(context);
      const answered = answer(
        await removeFederationRole(context.services, caller, accountId, role),
      );
      context.log.info("federation_role.removed", { accountId: logId(accountId) });
      return answered;
    },
  }),
  defineRoute({
    operationId: "deactivateAccount",
    method: "post",
    path: "/accounts/{accountId}/deactivate",
    permission: "user.manage",
    deniedStatus: 403,
    handler: async (context) => {
      const accountId = accountIdOf(context);
      parseNoBody(context.body);
      const change = { status: "deactivated" } as const;
      const answered = answer(
        await changeAccountStatus(context.services, callerOf(context), accountId, change),
      );
      context.log.info("account.deactivated", { accountId: logId(accountId) });
      return answered;
    },
  }),
  defineRoute({
    operationId: "blacklistAccount",
    method: "post",
    path: "/accounts/{accountId}/blacklist",
    permission: "user.manage",
    deniedStatus: 403,
    handler: async (context) => {
      const accountId = accountIdOf(context);
      const change = { status: "blacklisted", reason: parseReason(context.body) } as const;
      const answered = answer(
        await changeAccountStatus(context.services, callerOf(context), accountId, change),
      );
      // Never the reason (hard rule 2).
      context.log.info("account.blacklisted", { accountId: logId(accountId) });
      return answered;
    },
  }),
  defineRoute({
    operationId: "reactivateAccount",
    method: "post",
    path: "/accounts/{accountId}/reactivate",
    permission: "user.manage",
    deniedStatus: 403,
    handler: async (context) => {
      const accountId = accountIdOf(context);
      parseNoBody(context.body);
      const change = { status: "active" } as const;
      const answered = answer(
        await changeAccountStatus(context.services, callerOf(context), accountId, change),
      );
      context.log.info("account.reactivated", { accountId: logId(accountId) });
      return answered;
    },
  }),
];
