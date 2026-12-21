import { TransactionConflictError } from "@judokisa/db";
import { problem, problemCode } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import { bilingual, object } from "./edit-input.ts";
import { managedResponse, requireIfMatch } from "./managed-http.ts";
import {
  changeStatus,
  CompetitionNotEnded,
  InvalidStatusChange,
  PublishIncomplete,
} from "./status.ts";

export async function changeCompetitionStatus(
  { principal, params, body, services, ifMatch }: RequestContext,
  kind: "publish" | "cancel" | "complete",
) {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const { transactions, clock, recordPublishedCancellation } = services;
  if (!transactions) throw problem(503, "service_unavailable");
  const edit = {
    actor: principal,
    competitionId: params.competitionId ?? "",
    ifMatch: requireIfMatch(ifMatch),
  };
  if (kind !== "cancel" && body !== undefined) throw problem(422, "unknown_field");
  const change =
    kind === "cancel"
      ? { kind, reason: bilingual(object(body, ["reason"]).reason, "reason") }
      : { kind };
  try {
    return managedResponse(
      await changeStatus(transactions, clock, edit, change, recordPublishedCancellation),
    );
  } catch (error) {
    if (error instanceof TransactionConflictError) throw problem(503, "service_unavailable");
    if (error instanceof InvalidStatusChange) throw problem(409, "invalid_status_change");
    if (error instanceof CompetitionNotEnded) throw problem(409, "competition_not_ended");
    if (error instanceof PublishIncomplete) {
      // Publish takes no body. Each issue refers to the root and names a checklist item.
      throw problem(422, "publish_incomplete", {
        errors: error.missing.map((item) => ({ pointer: "", code: problemCode(item) })),
      });
    }
    throw error;
  }
}
