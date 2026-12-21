import { TransactionConflictError } from "@judokisa/db";
import { API_BASE } from "../app.ts";
import { problem, problemCode } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import {
  addCategory,
  CategoryEditError,
  changeCategory,
  reorderCategories,
  replaceExtraFields,
} from "./category-edits.ts";
import {
  parseCategory,
  parseCategoryOrder,
  parseCategoryPatch,
  parseExtraFields,
} from "./category-input.ts";
import { categoryScope } from "./category-repository.ts";
import { requireIdempotencyKey } from "./creation-http.ts";
import { managedResponse, requireIfMatch } from "./managed-http.ts";
import { competitionScope } from "./managed-repository.ts";

export function categoryEditScope({ params, services }: RequestContext) {
  return categoryScope(services.db, params.categoryId ?? "");
}

export function categoryCreateScope({ params, services }: RequestContext) {
  return competitionScope(services.db, params.competitionKey ?? "");
}

export async function categoryEdit(
  { principal, params, body, services, ifMatch, idempotencyKey }: RequestContext,
  operation: "create" | "update" | "delete" | "reorder" | "replaceExtraFields",
) {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const { transactions, clock } = services;
  if (!transactions) throw problem(503, "service_unavailable");
  const edit = { actor: principal, ifMatch: requireIfMatch(ifMatch) };
  const parentEdit = { ...edit, competitionId: params.competitionId ?? "" };
  try {
    switch (operation) {
      case "create": {
        const key = requireIdempotencyKey(idempotencyKey).toLowerCase();
        const category = parseCategory(body);
        const request = JSON.stringify(body, [
          "entryType",
          "code",
          "name",
          "fi",
          "en",
          "minAge",
          "maxAge",
          "gender",
          "maxEntries",
          "weightClasses",
        ]);
        const result = await addCategory(
          transactions,
          clock,
          { ...edit, competitionId: params.competitionKey ?? "" },
          category,
          key,
          request,
        );
        if (result.outcome === "idempotency_key_reused")
          throw problem(409, "idempotency_key_reused");
        if (result.outcome !== "created") return managedResponse(result);
        return {
          status: 201 as const,
          headers: {
            etag: result.competitionVersion,
            location: API_BASE + "/categories/" + result.category.id,
          },
          body: result.category,
        };
      }
      case "update":
      case "delete": {
        const categoryId = params.categoryId ?? "";
        const patch = operation === "update" ? parseCategoryPatch(body) : null;
        const result = await changeCategory(transactions, clock, { ...edit, categoryId }, patch);
        if (result.outcome !== "ok") return managedResponse(result);
        if (operation === "delete") return { status: 204 as const };
        const category = result.competition.categories.find(({ id }) => id === categoryId);
        if (!category) throw new Error("Edited category missing");
        return { body: category, headers: { etag: category.version } };
      }
      case "reorder":
        return managedResponse(
          await reorderCategories(transactions, clock, parentEdit, parseCategoryOrder(body)),
        );
      case "replaceExtraFields":
        return managedResponse(
          await replaceExtraFields(transactions, clock, parentEdit, parseExtraFields(body)),
        );
    }
  } catch (error) {
    if (error instanceof TransactionConflictError) throw problem(503, "service_unavailable");
    if (!(error instanceof CategoryEditError)) throw error;
    if (error.reason === "category_has_entries" || error.reason === "extra_field_has_values")
      throw problem(409, error.reason);
    throw problem(422, "validation_failed", {
      errors: [{ pointer: "/" + (error.field ?? ""), code: problemCode(error.reason) }],
    });
  }
}
