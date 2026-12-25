import { editRights, entryRights, type Principal } from "@judokisa/authz";
import { problem } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import { competitionScope } from "./managed-repository.ts";
import type { ManagedCompetition, ManagementResult } from "./management.ts";

export function managedScope({ params, services }: RequestContext) {
  return competitionScope(services.db, params.competitionId ?? "");
}

export function requireIfMatch(ifMatch: string | undefined): string {
  if (!ifMatch) throw problem(400, "if_match_required");
  return ifMatch;
}

/** ManagedCompetition as the caller gets it: with their own rights, which are never stored with it. */
export function managedBody(principal: Principal, competition: ManagedCompetition) {
  return {
    ...competition,
    entryRights: entryRights(principal, competition.id),
    editRights: editRights(principal, competition.id),
  };
}

export function managedResponse(principal: Principal, result: ManagementResult) {
  switch (result.outcome) {
    case "forbidden":
      throw problem(403, "forbidden");
    case "not_found":
      throw problem(404, "not_found");
    case "version_mismatch":
      throw problem(412, "version_mismatch", { headers: { etag: result.etag } });
    case "ok":
      return {
        body: managedBody(principal, result.competition),
        headers: { etag: result.competition.version },
      };
  }
}
