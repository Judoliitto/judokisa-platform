// The search of the Users page (features/admin.md BR-ADM-001 to BR-ADM-003, searchUsers). The
// search text is personal data: it goes only into the request's body, never into an address,
// history state, storage or a log.
import type { components } from "@judokisa/api-client";

export type UserSearchResult = components["schemas"]["UserSearchResult"];
export type FederationRole = components["schemas"]["FederationRole"];
export type LoginStatus = UserSearchResult["loginStatus"];

/** In the order the filter lists them. */
export const FEDERATION_ROLES: readonly FederationRole[] = [
  "administrator",
  "commission",
  "coordinator",
  "course_instructor",
  "content_editor",
  "maintainer",
];

/**
 * The one filter "Tunnus": an account status, or whether there is a login at all, as a person
 * without one has no status (admin.md §5).
 */
export const ACCOUNT_FILTERS = ["", "any", "active", "deactivated", "blacklisted", "none"] as const;
export type AccountFilter = (typeof ACCOUNT_FILTERS)[number];

export interface UserCriteria {
  q: string;
  account: AccountFilter;
  role: FederationRole | "";
}

export const NO_CRITERIA: UserCriteria = { q: "", account: "", role: "" };

export const MAX_QUERY = 200;

/**
 * BR-ADM-002: a text of two characters, a role, or a status that shuts an account out. So the
 * whole register is never listed; the API refuses the same searches.
 */
export function isSearchable({ q, account, role }: UserCriteria): boolean {
  return (
    Array.from(q.normalize("NFC").trim()).length >= 2 ||
    role !== "" ||
    account === "deactivated" ||
    account === "blacklisted"
  );
}

export function searchBody(
  { q, account, role }: UserCriteria,
  cursor?: string,
): components["schemas"]["UserSearch"] {
  const text = q.trim();
  return {
    ...(text ? { q: text } : {}),
    ...(role ? { role } : {}),
    ...(account === "any" ? { hasLogin: true } : {}),
    ...(account === "none" ? { hasLogin: false } : {}),
    ...(account === "active" || account === "deactivated" || account === "blacklisted"
      ? { accountStatus: account }
      : {}),
    ...(cursor ? { cursor } : {}),
  };
}
