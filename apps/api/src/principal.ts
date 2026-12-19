// Maps a request's credential to exactly one principal (authorization.md §3).
//
// Slice 0a has no token verification yet (identity arrives in slice 2), so the only principal
// that can be resolved is the visitor. Any credential is refused with 401 rather than ignored:
// a request is never served as someone it did not prove to be. More than one credential is
// refused with 400 multiple_credentials.
import type { Principal } from "@judokisa/authz";
import { problem } from "./problem.ts";

export type PrincipalResolver = (request: Request) => Promise<Principal>;

/** Headers that carry a credential (conventions §9). */
const CREDENTIAL_HEADERS = ["authorization", "judokisa-app-key"] as const;

export const resolvePrincipal: PrincipalResolver = (request) => {
  const present = CREDENTIAL_HEADERS.filter((name) => (request.headers.get(name) ?? "") !== "");
  if (present.length > 1) return Promise.reject(problem(400, "multiple_credentials"));
  if (present.length === 1) return Promise.reject(problem(401, "unauthenticated"));
  return Promise.resolve({ kind: "visitor" });
};
