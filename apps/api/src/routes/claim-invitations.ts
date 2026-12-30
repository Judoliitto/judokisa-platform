// Invitations to a person's own login (features/identity-accounts.md §4). Redeeming one is
// `createAccount`. No answer has the link or its token, for anyone (ADR-0012 §3).
import { isUuidV7 } from "@judokisa/db";
import { logId } from "@judokisa/log";
import { parseClaimInvitation, parseClaimToken } from "../accounts/claim-input.ts";
import { loadClaimInvitation } from "../accounts/claim-invitation-repository.ts";
import {
  createClaimInvitation,
  previewClaimInvitation,
  revokeClaimInvitation,
} from "../accounts/claim-invitations.ts";
import { requireIdempotencyKey } from "../competitions/creation-http.ts";
import { loadPersonResource } from "../persons/profile-repository.ts";
import { problem, type ApiProblem } from "../problem.ts";
import { defineRoute } from "../route.ts";

/** Why a token can't be used, for the landing page and `createAccount` alike. */
export function tokenProblem(why: "not_found" | "used" | "revoked" | "expired"): ApiProblem {
  switch (why) {
    case "not_found":
      return problem(404, "not_found");
    case "used":
      return problem(409, "invitation_used");
    case "revoked":
      return problem(409, "invitation_revoked");
    case "expired":
      return problem(409, "invitation_expired");
  }
}

export const claimInvitationRoutes = [
  defineRoute({
    operationId: "createClaimInvitation",
    method: "post",
    path: "/persons/{personId}/claim-invitations",
    permission: "claim_invitation.create",
    viewPermission: "person.view",
    scope: async ({ principal, params, services }) => {
      const personId = params["personId"]?.toLowerCase() ?? "";
      return isUuidV7(personId) ? loadPersonResource(services.db, principal, personId) : null;
    },
    handler: async ({ principal, params, body, idempotencyKey, services, log }) => {
      if (principal.kind !== "account") throw problem(403, "forbidden");
      const personId = params["personId"]?.toLowerCase() ?? "";
      const result = await createClaimInvitation(services, {
        principal,
        personId,
        idempotencyKey: requireIdempotencyKey(idempotencyKey).toLowerCase(),
        ...parseClaimInvitation(body),
      });
      switch (result.outcome) {
        case "unauthenticated":
          throw problem(401, "unauthenticated");
        case "not_found":
          throw problem(404, "not_found");
        case "forbidden":
          throw problem(403, "forbidden");
        case "validation_failed":
          throw problem(422, result.outcome, { errors: result.errors });
        case "idempotency_key_reused":
          throw problem(409, "idempotency_key_reused");
        case "invitation_not_pending":
          throw problem(409, "invitation_not_pending");
        case "person_has_account":
          throw problem(409, "person_has_account");
        case "email_in_use":
          throw problem(409, "email_in_use");
        case "created":
          log.info("claim_invitation.created", {
            invitationId: logId(result.invitation.id),
            personId: logId(personId),
          });
          return { status: 201, body: result.invitation };
      }
    },
  }),
  defineRoute({
    operationId: "revokeClaimInvitation",
    method: "post",
    path: "/claim-invitations/{invitationId}/revoke",
    permission: "claim_invitation.create",
    scope: async ({ principal, params, services }) => {
      const id = params["invitationId"]?.toLowerCase() ?? "";
      const invitation = isUuidV7(id) ? await loadClaimInvitation(services.db, { id }) : undefined;
      return invitation ? loadPersonResource(services.db, principal, invitation.personId) : null;
    },
    handler: async ({ principal, params, services, log }) => {
      if (principal.kind !== "account") throw problem(404, "not_found");
      const invitationId = params["invitationId"]?.toLowerCase() ?? "";
      const outcome = await revokeClaimInvitation(services, principal, invitationId);
      if (outcome === "not_found") throw problem(404, "not_found");
      if (outcome === "invitation_not_pending") throw problem(409, "invitation_not_pending");
      log.info("claim_invitation.revoked", { invitationId: logId(invitationId) });
      return { status: 204 };
    },
  }),
  defineRoute({
    operationId: "previewClaimInvitation",
    method: "post",
    path: "/claim-invitations/preview",
    permission: "claim_invitation.accept",
    handler: async ({ body, services }) => {
      const preview = await previewClaimInvitation(
        services.db,
        parseClaimToken(body),
        services.clock.now(),
      );
      if (preview.outcome !== "usable") throw tokenProblem(preview.outcome);
      return { body: preview.names };
    },
  }),
];
