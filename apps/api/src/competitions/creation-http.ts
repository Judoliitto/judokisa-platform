import { authorize, type Principal } from "@judokisa/authz";
import { TransactionConflictError } from "@judokisa/db";
import { API_BASE } from "../app.ts";
import { problem, problemCode, type FieldIssue } from "../problem.ts";
import type { ApiResult, RequestContext } from "../route.ts";
import { LEVELS } from "./calendar.ts";
import { createDraft, type NewCompetition } from "./creation.ts";
import type { CreationKey } from "./creation-repository.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields = ["name", "level", "startsOn", "endsOn"];

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000"))
    return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// AC-CMP-005. Commission members lack competition.create, but a KV request
// belongs on the operation they can use. The router still records a denial.
export function deniedCreation(principal: Principal, body: unknown) {
  if (
    body &&
    typeof body === "object" &&
    "level" in body &&
    body.level === "KV" &&
    authorize(principal, "competition.create_kv").allowed
  ) {
    return problem(422, "kv_needs_kv_operation");
  }
  return undefined;
}

function parseDraft(body: unknown, kv: boolean): NewCompetition {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw problem(422, "validation_failed");
  const record = body as Record<string, unknown>;
  if (Object.keys(record).some((key) => !fields.includes(key))) throw problem(422, "unknown_field");
  const { name: rawName, startsOn, endsOn, level = kv ? "KV" : undefined } = record;
  if (!kv && level === "KV") throw problem(422, "kv_needs_kv_operation");

  const name = typeof rawName === "string" ? rawName.trim() : "";
  const errors: FieldIssue[] = [];
  if (!name) errors.push({ pointer: "/name", code: problemCode("required") });
  else if (Array.from(name).length > 200)
    errors.push({ pointer: "/name", code: problemCode("too_long") });
  else if (!name.isWellFormed() || name.includes("\0"))
    errors.push({ pointer: "/name", code: problemCode("invalid_value") });

  const validLevel = LEVELS.find((candidate) => level === candidate);
  if (!validLevel || (kv && level !== "KV")) {
    errors.push({
      pointer: "/level",
      code: problemCode(level === undefined ? "required" : "invalid_value"),
    });
  }
  for (const field of ["startsOn", "endsOn"]) {
    if (!isDate(record[field]))
      errors.push({
        pointer: "/" + field,
        code: problemCode(record[field] === undefined ? "required" : "invalid_date"),
      });
  }
  if (isDate(startsOn) && isDate(endsOn) && startsOn > endsOn) {
    errors.push(
      { pointer: "/startsOn", code: problemCode("date_order") },
      { pointer: "/endsOn", code: problemCode("date_order") },
    );
  }
  if (errors.length || !validLevel || !isDate(startsOn) || !isDate(endsOn)) {
    throw problem(422, "validation_failed", { errors });
  }
  return { name, level: validLevel, startsOn, endsOn };
}

export function requireIdempotencyKey(value: string | undefined) {
  if (!value || !uuid.test(value)) throw problem(400, "malformed_request");
  return value;
}

export async function createCompetition(
  { principal, body, services, idempotencyKey }: RequestContext,
  operation: Exclude<CreationKey["operation"], "category.create" | "competition_staff.add">,
): Promise<ApiResult> {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const requestKey = requireIdempotencyKey(idempotencyKey);
  const draft = parseDraft(body, operation === "competition.create_kv");
  const { transactions, clock } = services;
  if (!transactions) throw problem(503, "service_unavailable");
  const key = { actorAccountId: principal.accountId, operation, key: requestKey };
  // Fixed property order, retaining the distinction between omitted and explicit KV.
  const request = JSON.stringify(body, fields);
  try {
    const result = await createDraft(transactions, clock, key, draft, request);
    if (result.outcome === "idempotency_key_reused") throw problem(409, "idempotency_key_reused");
    const competition = result.competition;
    return {
      status: 201,
      headers: {
        etag: competition.version,
        location: API_BASE + "/manage/competitions/" + competition.id,
      },
      body: competition,
    };
  } catch (error) {
    if (error instanceof TransactionConflictError) throw problem(503, "service_unavailable");
    throw error;
  }
}
