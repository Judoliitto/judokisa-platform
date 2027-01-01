// Waiting work that the caller may decide (features/admin-tasks.md §4).
import type { Principal } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import {
  getAdminTasks,
  listAdminGuardianRequests,
} from "../delegations/waiting-guardian-requests.ts";
import { badRequest, cursorParam, encodeCursor } from "../paging.ts";
import { problem } from "../problem.ts";
import { defineRoute } from "../route.ts";

function account(principal: Principal) {
  if (principal.kind !== "account") throw problem(401, "unauthenticated");
  return principal;
}

function requestKey(query: URLSearchParams, filters: readonly string[], now: Date) {
  const key = cursorParam(query, filters, 2, now);
  if (key === null) return null;
  const [expiresAt, id] = key;
  if (!expiresAt || !id || !isUuidV7(id)) throw badRequest();
  const date = new Date(expiresAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== expiresAt) throw badRequest();
  return { expiresAt, id };
}

export const adminTaskRoutes = [
  defineRoute({
    operationId: "getAdminTasks",
    method: "get",
    path: "/admin/tasks",
    permission: "user.manage",
    publicApi: "first-party",
    cache: "private",
    deniedStatus: 403,
    handler: async ({ principal, services }) => ({
      body: await getAdminTasks(services.db, account(principal), services.clock.now()),
    }),
  }),
  defineRoute({
    operationId: "listAdminGuardianRequests",
    method: "get",
    path: "/admin/guardian-requests",
    permission: "user.manage",
    publicApi: "first-party",
    cache: "private",
    deniedStatus: 403,
    handler: async ({ principal, query, services }) => {
      const caller = account(principal);
      const now = services.clock.now();
      const group = query.get("group") ?? "administrator";
      if (group !== "administrator" && group !== "family") throw badRequest();
      const filters = ["admin-guardian-requests", caller.accountId, group];
      const { items, next } = await listAdminGuardianRequests(
        services.db,
        caller,
        now,
        requestKey(query, filters, now),
        group,
      );
      return {
        body: { items, nextCursor: next && encodeCursor(filters, [next.expiresAt, next.id], now) },
      };
    },
  }),
];
