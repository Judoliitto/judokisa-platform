// What an Administrator does to an account (features/admin.md BR-ADM-008 to BR-ADM-013). Pure, so
// it is tested without rendering. The API decides every one of these; this only follows its answer.
import type { components } from "@judokisa/api-client";
import { browserApi } from "./api.ts";
import type { AuthHeaders } from "./authorized.ts";
import { inviteOutcome } from "./invitation.ts";
import type { VerificationCheck, VerificationError } from "./admin-verification.ts";
import type { UserPage } from "./admin-person.ts";
import type { FederationRole } from "./admin-users.ts";

export type AdministeredAccount = components["schemas"]["AdministeredAccount"];
export type UserAccount = components["schemas"]["UserAccount"];

export type AccountAction =
  | { kind: "grant" | "remove"; role: FederationRole }
  | { kind: "deactivate" | "blacklist" | "reactivate" };

export const MAX_REASON = 1000;

/**
 * The page after the action, from the operation's own answer: nothing else about the person has
 * changed, so they aren't read again. The answer has no times, so what happened now gets today's
 * date.
 */
export function pageAfter(
  page: UserPage,
  answer: AdministeredAccount,
  { action, reason, today }: { action: AccountAction; reason: string; today: string },
): UserPage {
  if (page.account === null) return page;
  // Noon in UTC is the same day in Finland. Only the day is shown.
  const now = `${today}T12:00:00.000Z`;
  const { status } = answer;
  const isSame = status === page.account.status;
  const known = new Map(page.federationRoles.map((held) => [held.role, held]));
  return {
    ...page,
    account: {
      ...page.account,
      status,
      deactivatedAt: status !== "deactivated" ? null : isSame ? page.account.deactivatedAt : now,
      blacklistedAt:
        status !== "blacklisted"
          ? null
          : action.kind === "blacklist"
            ? now
            : page.account.blacklistedAt,
      blacklistReason:
        status !== "blacklisted"
          ? null
          : action.kind === "blacklist"
            ? reason
            : page.account.blacklistReason,
    },
    federationRoles: answer.federationRoles.map(
      (role) =>
        known.get(role) ?? {
          role,
          grantedAt: action.kind === "grant" && action.role === role ? now : null,
          grantedBy: null,
        },
    ),
  };
}

export type AccountRefusal =
  "account_not_active" | "last_administrator" | "own_administrator_role" | "own_account" | "other";

const REFUSALS: readonly string[] = [
  "account_not_active",
  "last_administrator",
  "own_administrator_role",
  "own_account",
];

/** Why the API refused, as a key of the messages. */
export const refusalOf = (code: string | undefined): AccountRefusal =>
  code !== undefined && REFUSALS.includes(code) ? (code as AccountRefusal) : "other";

type Call = <T extends { response: Response }>(
  request: (headers: AuthHeaders) => Promise<T>,
) => Promise<T>;

type InvitationBody = VerificationCheck & { email: string };
type PendingInvitation = NonNullable<UserPage["claimInvitation"]>;

export async function createAdminInvitation(
  call: Call,
  personId: string,
  body: InvitationBody,
  key: string,
) {
  try {
    const { response, data, error } = await call((headers) =>
      browserApi.POST("/persons/{personId}/claim-invitations", {
        headers,
        params: { path: { personId }, header: { "Idempotency-Key": key } },
        body,
      }),
    );
    if (response.status === 201 && data) {
      // The write response includes the address for the guardian flow. The admin view keeps only
      // the same fields as getUser.
      const { id, createdAt, expiresAt } = data;
      const invitation: PendingInvitation = { id, createdAt, expiresAt };
      return { kind: "done", invitation } as const;
    }
    const problem = error as
      { code?: string; errors?: { pointer?: string; code: string }[] } | undefined;
    if (response.status === 409 && problem?.code === "invitation_not_pending")
      return { kind: "ended" } as const;
    if (response.status === 422) {
      const field = problem?.errors?.[0];
      if (field?.pointer === "/check" && field.code === "invalid_value")
        return { kind: "guardian" } as const;
      const verification: VerificationError | null =
        field?.pointer === "/check" ? "method" : field?.pointer === "/checkNote" ? "note" : null;
      if (verification && field?.code === "required")
        return { kind: "verification", field: verification } as const;
      if (field?.pointer !== "/email") return { kind: "failed" } as const;
    }
    const kind = inviteOutcome(response.status, problem?.code, problem?.errors?.[0]?.code);
    return { kind: kind === "done" ? "failed" : kind } as const;
  } catch {
    return { kind: "failed" } as const;
  }
}
