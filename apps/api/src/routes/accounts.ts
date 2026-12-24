import { finnishToday } from "../principal.ts";
import { uuidv7Generator } from "@judokisa/db";
import { code, logId, type Logger } from "@judokisa/log";
import { problem } from "../problem.ts";
import { defineRoute, type ApiResult, type Services } from "../route.ts";
import { hasClaimToken, parseClaimToken } from "../accounts/claim-input.ts";
import { redeemClaimInvitation } from "../accounts/claim-invitations.ts";
import { insertAccount, parseFirstTimeProfile, signupAllowed } from "../accounts/signup.ts";
import { tokenProblem } from "./claim-invitations.ts";
import { sessionCookieHeaders } from "./identity.ts";

/** The new account's first session. */
async function signedIn(
  identity: NonNullable<Services["identity"]>,
  accountId: string,
): Promise<ApiResult> {
  const { accessToken, refreshToken } = await identity.signInAccount(accountId);
  return { status: 201, body: { accessToken }, headers: sessionCookieHeaders(refreshToken) };
}

/** BR-ID-019. The identity is kept when it fails: the user may have another link. */
async function accountFromInvitation(
  services: Services,
  subject: string,
  token: string,
  log: Logger,
): Promise<string> {
  const result = await redeemClaimInvitation(services, subject, token);
  switch (result.outcome) {
    case "unauthenticated":
      throw problem(401, "unauthenticated");
    case "account_exists":
      throw problem(409, "account_exists");
    case "person_has_account":
      throw problem(409, "person_has_account");
    case "email_in_use":
      throw problem(409, "email_in_use");
    case "created":
      log.info("claim_invitation.accepted", {
        invitationId: logId(result.invitationId),
        accountId: logId(result.accountId),
        personId: logId(result.personId),
      });
      return result.accountId;
    default:
      throw tokenProblem(result.outcome);
  }
}

export const accountRoutes = [
  defineRoute({
    operationId: "createAccount",
    method: "post",
    path: "/accounts",
    permission: "account.create",
    handler: async ({ principal, body, services, log }) => {
      const { identity, transactions, clock } = services;
      if (!identity) throw problem(404, "not_found");
      if (principal.kind === "account") throw problem(409, "account_exists");
      if (principal.kind !== "new_identity") throw problem(401, "unauthenticated");
      if (hasClaimToken(body)) {
        const token = parseClaimToken(body);
        return signedIn(
          identity,
          await accountFromInvitation(services, principal.subject, token, log),
        );
      }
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
      return signedIn(identity, created.accountId);
    },
  }),
];
