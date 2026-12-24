// Own-login invitations (features/identity-accounts.md §5, BR-ID-018, BR-ID-019): what the answers
// of the four operations mean. No age or role rules here.
import { browserApi } from "./api.ts";
import type { AuthHeaders } from "./authorized.ts";

export type InviteError = "required" | "invalid" | "tooLong" | "inUse";

/** What `createClaimInvitation` came to. */
export type InviteOutcome =
  "done" | InviteError | "tooMany" | "changed" | "ended" | "refused" | "failed";

const EMAIL_ERRORS: Record<string, InviteError> = {
  required: "required",
  invalid_email: "invalid",
  too_long: "tooLong",
};

export function inviteOutcome(
  status: number,
  code: string | undefined,
  emailCode?: string,
): InviteOutcome {
  if (status === 201) return "done";
  if (status === 422) return EMAIL_ERRORS[emailCode ?? ""] ?? "invalid";
  if (status === 409 && code === "email_in_use") return "inUse";
  // The person got a login meanwhile.
  if (status === 409 && code === "person_has_account") return "changed";
  if (status === 404) return "ended";
  if (status === 403) return "refused";
  if (status === 429) return "tooMany";
  return "failed";
}

export async function createInvitation(
  call: <T extends { response: Response }>(
    request: (headers: AuthHeaders) => Promise<T>,
  ) => Promise<T>,
  personId: string,
  email: string,
  key: string,
): Promise<InviteOutcome> {
  try {
    const { response, error } = await call((headers) =>
      browserApi.POST("/persons/{personId}/claim-invitations", {
        headers,
        params: { path: { personId }, header: { "Idempotency-Key": key } },
        body: { email },
      }),
    );
    const problem = error as { code?: string; errors?: { code: string }[] } | undefined;
    return inviteOutcome(response.status, problem?.code, problem?.errors?.[0]?.code);
  } catch {
    return "failed";
  }
}

/** What `revokeClaimInvitation` came to: 409 and 404 mean it had ended or is not the caller's. */
export function revokeInvitationOutcome(status: number): "done" | "ended" | "refused" | "failed" {
  if (status === 204) return "done";
  if (status === 409 || status === 404) return "ended";
  if (status === 403) return "refused";
  return "failed";
}

/** Why a link can't be used. None of these says whose it was. */
export type DeadLink = "expired" | "used" | "revoked" | "notFound" | "hasAccount";

const DEAD: Record<string, DeadLink> = {
  invitation_expired: "expired",
  invitation_used: "used",
  invitation_revoked: "revoked",
  person_has_account: "hasAccount",
};

/**
 * A refusal of `previewClaimInvitation` or of `createAccount` with a token that ends the link;
 * null when it doesn't. A 422 means the string can't be a token at all.
 */
export function deadLink(status: number, code: string | undefined): DeadLink | null {
  if (status === 404 || (status === 422 && code === "validation_failed")) return "notFound";
  return status === 409 ? (DEAD[code ?? ""] ?? null) : null;
}

/** The token after the `#` of the link's address, or null. */
export function tokenOf(hash: string): string | null {
  return hash.replace(/^#/, "") || null;
}
