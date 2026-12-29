// One person for Administrators (features/admin.md §4). An unknown person answers 404 to them only:
// anyone else gets 403 before they are looked up (AC-ADM-003).
import { isAdministratorOver, type AccountPrincipal } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { badRequest, cursorParam, encodeCursor, limitParam } from "../paging.ts";
import { recordPersonViewed } from "../persons/person-viewed.ts";
import { problem } from "../problem.ts";
import { defineRoute, type RequestContext } from "../route.ts";
import { loadHistory, type PageKey } from "../users/history.ts";
import { loadPersonPage } from "../users/person-page.ts";

function callerOf({ principal }: RequestContext): AccountPrincipal {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  return principal;
}

/** The person ID in the path as the database spells it; a UUID may be sent in upper case. */
function personIdOf({ params }: RequestContext): string {
  const personId = params["personId"]?.toLowerCase() ?? "";
  if (!isUuidV7(personId)) throw problem(404, "not_found");
  return personId;
}

function pageKey(query: URLSearchParams, personId: string, now: Date): PageKey | null {
  const [occurredAt, id] = cursorParam(query, [personId], 2, now) ?? [];
  if (occurredAt === undefined || id === undefined) return null;
  if (Number.isNaN(Date.parse(occurredAt)) || !isUuidV7(id)) throw badRequest();
  return { occurredAt, id };
}

export const userPageRoutes = [
  defineRoute({
    operationId: "getUser",
    method: "get",
    path: "/users/{personId}",
    permission: "user.manage",
    cache: "private",
    deniedStatus: 403,
    handler: async (context) => {
      const { services } = context;
      const personId = personIdOf(context);
      const caller = callerOf(context);
      const page = await loadPersonPage(services.db, caller, personId, services.clock.now());
      if (!page) throw problem(404, "not_found");
      // Also a guardian's own child: this is the administration, not Omat (AC-ADM-005).
      if (isAdministratorOver(caller, personId))
        await recordPersonViewed(services, caller, personId);
      return { body: page, headers: { etag: page.person.version } };
    },
  }),
  defineRoute({
    operationId: "listUserHistory",
    method: "get",
    path: "/users/{personId}/history",
    permission: "audit_log.view",
    cache: "private",
    deniedStatus: 403,
    handler: async (context) => {
      const { services, query } = context;
      const personId = personIdOf(context);
      const caller = callerOf(context);
      const now = services.clock.now();
      const limit = limitParam(query);
      const entries = await loadHistory(
        services.db,
        personId,
        limit,
        pageKey(query, personId, now),
      );
      if (!entries) throw problem(404, "not_found");
      // The history holds the person's details, so reading it is an opening too.
      if (isAdministratorOver(caller, personId))
        await recordPersonViewed(services, caller, personId);
      const items = entries.slice(0, limit);
      const last = items.at(-1);
      const nextCursor =
        entries.length > limit && last
          ? encodeCursor([personId], [last.occurredAt, last.id], now)
          : null;
      return { body: { items, nextCursor } };
    },
  }),
];
