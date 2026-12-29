// What an Administrator does to an account (features/admin.md BR-ADM-008 to BR-ADM-013). Pure, so
// it is tested without rendering. The API decides every one of these; this only follows its answer.
import type { components } from "@judokisa/api-client";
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
