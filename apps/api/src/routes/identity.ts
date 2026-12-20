import { isUuidV7 } from "@judokisa/db";
import { problem } from "../problem.ts";
import { defineRoute, type Services } from "../route.ts";

function local(services: Services) {
  if (!services.identity) throw problem(404, "not_found");
  return services.identity;
}

export const identityRoutes = [
  defineRoute({
    operationId: "getLocalKeys",
    method: "get",
    path: "/auth/local/jwks",
    permission: "session.manage",
    cache: "private",
    handler: ({ services }) => Promise.resolve({ body: local(services).jwks }),
  }),
  defineRoute({
    operationId: "listLocalPersonas",
    method: "get",
    path: "/auth/local/personas",
    permission: "session.manage",
    cache: "private",
    handler: async ({ services }) => {
      local(services);
      const { rows } = await services.db
        .query(`SELECT a.id,p.first_name AS "firstName",p.last_name AS "lastName"
      FROM accounts a JOIN persons p ON p.id=a.person_id WHERE a.persona_shortcut AND a.status='active' ORDER BY a.id`);
      return { body: { items: rows } };
    },
  }),
  defineRoute({
    operationId: "signInLocalPersona",
    method: "post",
    path: "/auth/local",
    permission: "session.manage",
    handler: async ({ body, services }) => {
      const identity = local(services);
      if (
        !body ||
        typeof body !== "object" ||
        Object.keys(body).length !== 1 ||
        !("accountId" in body) ||
        typeof body.accountId !== "string" ||
        !isUuidV7(body.accountId)
      )
        throw problem(400, "malformed_request");
      const { accessToken, refreshToken } = await identity.signIn(body.accountId);
      return {
        body: { accessToken },
        headers: {
          "set-cookie": `__Secure-judokisa=${refreshToken}; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=15552000`,
        },
      };
    },
  }),
  defineRoute({
    operationId: "getMyAccount",
    method: "get",
    path: "/me",
    permission: "account.manage",
    cache: "private",
    scope: ({ principal }) =>
      Promise.resolve(principal.kind === "account" ? { personIds: [principal.personId] } : null),
    handler: async ({ principal, services }) => {
      if (principal.kind !== "account") throw problem(401, "unauthenticated");
      const {
        rows: [person],
      } = await services.db.query<{ id: string; firstName: string; lastName: string }>(
        'SELECT id,first_name AS "firstName",last_name AS "lastName" FROM persons WHERE id=$1',
        [principal.personId],
      );
      if (!person) throw problem(404, "not_found");
      return {
        body: {
          accountId: principal.accountId,
          person,
          roles: [
            ...principal.federationRoles,
            ...principal.competitionRoles.map((row) => row.role),
            ...principal.clubRoles.map((row) => row.role),
            ...(principal.referee ? ["referee"] : []),
          ],
        },
      };
    },
  }),
];
