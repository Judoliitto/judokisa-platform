import { createHash } from "node:crypto";
import { isUuidV7, TransactionConflictError } from "@judokisa/db";
import { API_BASE } from "../app.ts";
import { problem, problemCode } from "../problem.ts";
import type { ApiResult, RequestContext } from "../route.ts";
import { requireIdempotencyKey } from "./creation-http.ts";
import { object } from "./edit-input.ts";
import {
  addStaff,
  listStaff,
  mayAssign,
  removeStaff,
  searchCandidates,
  setPrimaryContact,
  STAFF_ROLES,
  staffRowScope,
  type StaffRole,
} from "./staff.ts";

export function staffScope({ params, services }: RequestContext) {
  return staffRowScope(services.db, params.staffId ?? "");
}

function services(context: RequestContext) {
  const { principal } = context;
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const { transactions, clock } = context.services;
  if (!transactions) throw problem(503, "service_unavailable");
  return { actor: principal, transactions, clock };
}

async function retrying<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof TransactionConflictError) throw problem(503, "service_unavailable");
    throw error;
  }
}

function field(pointer: string, code: "required" | "invalid_value" | "too_short" | "too_long") {
  return problem(422, "validation_failed", { errors: [{ pointer, code: problemCode(code) }] });
}

async function staffList(context: RequestContext, competitionId: string): Promise<ApiResult> {
  const items = await listStaff(context.services.db, competitionId);
  const body = { items, nextCursor: null };
  const digest = createHash("sha256").update(JSON.stringify(body)).digest("base64url");
  return { body, headers: { etag: `"${digest.slice(0, 27)}"` } };
}

/** listCompetitionStaff (BR-CMP-025). One page: a competition has few staff. */
export function listCompetitionStaff(context: RequestContext) {
  return staffList(context, context.params.competitionId ?? "");
}

/** searchStaffCandidates. The text arrives in the body, never in the URL or a log. */
export async function searchStaffCandidates(context: RequestContext): Promise<ApiResult> {
  const { q } = object(context.body, ["q"]);
  if (q === undefined) throw field("/q", "required");
  if (typeof q !== "string" || !q.isWellFormed() || q.includes("\0")) {
    throw field("/q", "invalid_value");
  }
  const text = q.trim();
  if (Array.from(text).length < 2) throw field("/q", "too_short");
  if (Array.from(text).length > 200) throw field("/q", "too_long");
  const items = await searchCandidates(context.services.db, text);
  return { body: { items, nextCursor: null } };
}

function parseAddition(body: unknown): { accountId: string; role: StaffRole } {
  const { accountId, role } = object(body, ["accountId", "role"]);
  const errors = [];
  if (accountId === undefined)
    errors.push({ pointer: "/accountId", code: problemCode("required") });
  else if (typeof accountId !== "string" || !isUuidV7(accountId))
    errors.push({ pointer: "/accountId", code: problemCode("invalid_value") });
  const known = STAFF_ROLES.find((candidate) => candidate === role);
  if (role === undefined) errors.push({ pointer: "/role", code: problemCode("required") });
  else if (!known) errors.push({ pointer: "/role", code: problemCode("invalid_value") });
  if (errors.length || typeof accountId !== "string" || !known) {
    throw problem(422, "validation_failed", { errors });
  }
  return { accountId: accountId.toLowerCase(), role: known };
}

/** addCompetitionStaff (BR-CMP-024). */
export async function addCompetitionStaff(context: RequestContext): Promise<ApiResult> {
  const { actor, transactions, clock } = services(context);
  const requestKey = requireIdempotencyKey(context.idempotencyKey);
  const addition = parseAddition(context.body);
  const competitionId = context.params.competitionId ?? "";
  if (!mayAssign(actor, competitionId, addition.role)) throw problem(403, "forbidden");
  const result = await retrying(() =>
    addStaff(transactions, clock, actor, competitionId, addition, requestKey),
  );
  switch (result.outcome) {
    case "not_found":
      throw problem(404, "not_found");
    case "idempotency_key_reused":
      throw problem(409, "idempotency_key_reused");
    case "role_exists":
      throw problem(409, "staff_role_exists");
    case "unknown_account":
      throw field("/accountId", "invalid_value");
    case "created":
      return {
        status: 201,
        headers: { location: `${API_BASE}/competitions/${competitionId}/staff` },
        body: result.member,
      };
  }
}

/** removeCompetitionStaff (BR-CMP-024). */
export async function removeCompetitionStaff(context: RequestContext): Promise<ApiResult> {
  const { actor, transactions, clock } = services(context);
  if (context.body !== undefined) throw problem(422, "unknown_field");
  const staffId = context.params.staffId ?? "";
  const result = await retrying(() => removeStaff(transactions, clock, actor, staffId));
  switch (result.outcome) {
    case "not_found":
      throw problem(404, "not_found");
    case "forbidden":
      throw problem(403, "forbidden");
    case "already_removed":
      throw problem(409, "staff_already_removed");
    case "removed":
      return { status: 204 };
  }
}

/** setPrimaryContact (BR-CMP-024, BR-CMP-025). */
export async function setCompetitionPrimaryContact(context: RequestContext): Promise<ApiResult> {
  const { actor, transactions, clock } = services(context);
  if (context.body !== undefined) throw problem(422, "unknown_field");
  const staffId = context.params.staffId ?? "";
  const result = await retrying(() => setPrimaryContact(transactions, clock, actor, staffId));
  switch (result.outcome) {
    case "not_found":
      throw problem(404, "not_found");
    case "forbidden":
      throw problem(403, "forbidden");
    case "not_a_manager":
      throw problem(422, "not_a_competition_manager");
    case "ok":
      return staffList(context, result.competitionId);
  }
}
