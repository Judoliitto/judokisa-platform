import { isUuidV7 } from "@judokisa/db";
import { logId } from "@judokisa/log";
import { ltext } from "../competitions/overview.ts";
import { sessionSeconds } from "../local-identity.ts";
import { personEtag } from "../persons/date-of-birth.ts";
import { problem, problemCode } from "../problem.ts";
import { defineRoute, type Services } from "../route.ts";

/** One address with a dot in the domain; the identity service verifies it for real later. */
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function local(services: Services) {
  if (!services.identity) throw problem(404, "not_found");
  return services.identity;
}

export function sessionCookieHeaders(value: string) {
  return {
    "set-cookie": `__Secure-judokisa=${value}; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=${String(value ? sessionSeconds : 0)}`,
  };
}
export const identityRoutes = [
  defineRoute({
    operationId: "refreshSession",
    method: "post",
    path: "/auth/refresh",
    permission: "session.manage",
    beforeDateOfBirth: true,
    handler: async ({ services, sessionCookie }) => {
      if (!sessionCookie) throw problem(401, "unauthenticated");
      return { body: { accessToken: await local(services).refresh(sessionCookie) } };
    },
  }),
  defineRoute({
    operationId: "signOut",
    method: "post",
    path: "/auth/sign-out",
    permission: "session.manage",
    beforeDateOfBirth: true,
    handler: async ({ services, sessionCookie }) => {
      if (sessionCookie) await local(services).signOut(sessionCookie);
      return { status: 204, headers: sessionCookieHeaders("") };
    },
  }),
  defineRoute({
    operationId: "signOutEverywhere",
    method: "post",
    path: "/me/sign-out-everywhere",
    permission: "account.manage",
    beforeDateOfBirth: true,
    scope: ({ principal }) =>
      Promise.resolve(principal.kind === "account" ? { personIds: [principal.personId] } : null),
    handler: async ({ services, principal }) => {
      if (principal.kind !== "account") throw problem(401, "unauthenticated");
      await local(services).signOutEverywhere(principal.accountId);
      return { status: 204, headers: sessionCookieHeaders("") };
    },
  }),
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
      const { rows } = await services.db.query<{
        id: string;
        firstName: string;
        lastName: string;
        descriptionFi: string | null;
        descriptionEn: string | null;
      }>(`SELECT a.id,p.first_name AS "firstName",p.last_name AS "lastName",
        a.persona_description_fi AS "descriptionFi",a.persona_description_en AS "descriptionEn"
      FROM accounts a JOIN persons p ON p.id=a.person_id WHERE a.persona_shortcut AND a.status='active' ORDER BY a.id`);
      const items = rows.map(({ descriptionFi, descriptionEn, ...persona }) => ({
        ...persona,
        description: ltext(descriptionFi, descriptionEn),
      }));
      return { body: { items } };
    },
  }),
  defineRoute({
    operationId: "signInLocalPersona",
    method: "post",
    path: "/auth/local",
    permission: "session.manage",
    handler: async ({ body, log, services }) => {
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
      log.info("session.created", { accountId: logId(body.accountId) });
      return {
        body: { accessToken },
        headers: sessionCookieHeaders(refreshToken),
      };
    },
  }),
  defineRoute({
    operationId: "signInLocalEmail",
    method: "post",
    path: "/auth/local/email",
    permission: "session.manage",
    handler: async ({ body, services }) => {
      const identity = local(services);
      if (
        !body ||
        typeof body !== "object" ||
        Object.keys(body).length !== 1 ||
        !("email" in body) ||
        typeof body.email !== "string"
      )
        throw problem(400, "malformed_request");
      const email = body.email.trim().toLowerCase();
      if (email.length > 254 || !emailPattern.test(email)) {
        throw problem(422, "validation_failed", {
          errors: [{ pointer: "/email", code: problemCode("invalid_email") }],
        });
      }
      const signedIn = await identity.signInEmail(email);
      const answer = { accessToken: signedIn.accessToken, accountState: signedIn.state };
      // A new identity gets no session cookie until its account exists (BR-ID-010).
      return signedIn.state === "needs_profile"
        ? { body: answer }
        : { body: answer, headers: sessionCookieHeaders(signedIn.refreshToken) };
    },
  }),
  defineRoute({
    operationId: "getMyAccount",
    method: "get",
    path: "/me",
    permission: "account.manage",
    beforeDateOfBirth: true,
    cache: "private",
    scope: ({ principal }) =>
      Promise.resolve(principal.kind === "account" ? { personIds: [principal.personId] } : null),
    handler: async ({ principal, services }) => {
      if (principal.kind !== "account") throw problem(401, "unauthenticated");
      const {
        rows: [row],
      } = await services.db.query<{
        id: string;
        firstName: string;
        lastName: string;
        updatedAt: Date | null;
      }>(
        `SELECT id,first_name AS "firstName",last_name AS "lastName",updated_at AS "updatedAt"
        FROM persons WHERE id=$1`,
        [principal.personId],
      );
      if (!row) throw problem(404, "not_found");
      const { updatedAt, ...person } = row;
      return {
        body: {
          accountId: principal.accountId,
          // An unknown age is a missing date of birth (BR-ID-023): asked before anything else.
          accountState: principal.age === null ? "needs_date_of_birth" : "active",
          person,
          personVersion: personEtag(updatedAt),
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
