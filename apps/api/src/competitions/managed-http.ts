import { problem } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import { competitionScope } from "./managed-repository.ts";
import type { ManagementResult } from "./management.ts";

export function managedScope({ params, services }: RequestContext) {
  return competitionScope(services.db, params.competitionId ?? "");
}

export function requireIfMatch(ifMatch: string | undefined): string {
  if (!ifMatch) throw problem(400, "if_match_required");
  return ifMatch;
}

export function managedResponse(result: ManagementResult) {
  switch (result.outcome) {
    case "forbidden":
      throw problem(403, "forbidden");
    case "not_found":
      throw problem(404, "not_found");
    case "version_mismatch":
      throw problem(412, "version_mismatch", { headers: { etag: result.etag } });
    case "ok":
      return { body: result.competition, headers: { etag: result.competition.version } };
  }
}
