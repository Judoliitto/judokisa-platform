import { finnishToday } from "../principal.ts";
import { uuidv7Generator } from "@judokisa/db";
import { code, logId } from "@judokisa/log";
import { problem } from "../problem.ts";
import { defineRoute } from "../route.ts";
import { insertAccount, parseFirstTimeProfile, signupAllowed } from "../accounts/signup.ts";
import { sessionCookieHeaders } from "./identity.ts";

export const accountRoutes = [
  defineRoute({
    operationId: "createAccount",
    method: "post",
    path: "/accounts",
    permission: "account.create",
    handler: async ({ principal, body, services, log }) => {
      const { identity, transactions, clock } = services;
      if (!identity || !transactions) throw problem(404, "not_found");
      if (principal.kind === "account") throw problem(409, "account_exists");
      if (principal.kind !== "new_identity") throw problem(401, "unauthenticated");
      const now = clock.now();
      const today = finnishToday(now);
      const parsed = parseFirstTimeProfile(body, today);
      if (!parsed.ok) {
        throw parsed.code === "unknown_field"
          ? problem(422, "unknown_field", { errors: parsed.errors })
          : problem(422, "validation_failed", { errors: parsed.errors });
      }
      // BR-ID-012: nothing entered is stored, and the identity-service user is deleted.
      if (!signupAllowed(parsed.profile.dateOfBirth, today)) {
        await identity.deleteIdentity(principal.subject);
        log.info("account.signup_refused", { reason: code("under_13") });
        throw problem(422, "under_13_needs_guardian");
      }
      const nextId = uuidv7Generator(clock);
      const ids = { accountId: nextId(), personId: nextId() };
      const created = await transactions.write("account.create", (tx) =>
        insertAccount(tx, principal.subject, ids, parsed.profile),
      );
      if (!created) throw problem(409, "account_exists");
      log.info("account.created", {
        accountId: logId(created.accountId),
        personId: logId(created.personId),
      });
      const { accessToken, refreshToken } = await identity.signInAccount(created.accountId);
      return {
        status: 201,
        body: { accessToken },
        headers: sessionCookieHeaders(refreshToken),
      };
    },
  }),
];
