// The request bodies of the operations on an account. Problems name fields and codes, never values.
import type { FederationRoleId } from "@judokisa/authz";
import { problem, problemCode, type FieldIssue } from "../problem.ts";
import { FEDERATION_ROLES } from "./administer-account.ts";

export const maxReasonLength = 1000;

/** The body's one field. */
function onlyField(body: unknown, field: string): unknown {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    throw refused({ pointer: "/" + field, code: problemCode("required") });
  const unknown = Object.keys(body).filter((key) => key !== field);
  if (unknown.length > 0) {
    throw problem(422, "unknown_field", {
      errors: unknown.map((key) => ({ pointer: "/" + key, code: problemCode("unknown_field") })),
    });
  }
  return (body as Record<string, unknown>)[field];
}

const refused = (issue: FieldIssue) => problem(422, "validation_failed", { errors: [issue] });

export const federationRole = (value: unknown): FederationRoleId | undefined =>
  FEDERATION_ROLES.find((role) => role === value);

export function parseRole(body: unknown): FederationRoleId {
  const value = onlyField(body, "role");
  const role = federationRole(value);
  if (role) return role;
  throw refused({
    pointer: "/role",
    code: value === undefined ? problemCode("required") : problemCode("invalid_value"),
  });
}

/** BR-ADM-013. */
export function parseReason(body: unknown): string {
  const value = onlyField(body, "reason");
  const pointer = "/reason";
  if (value === undefined || value === null)
    throw refused({ pointer, code: problemCode("required") });
  if (typeof value !== "string" || !value.isWellFormed() || value.includes("\0"))
    throw refused({ pointer, code: problemCode("invalid_value") });
  const reason = value.trim();
  if (!reason) throw refused({ pointer, code: problemCode("required") });
  if (Array.from(reason).length > maxReasonLength)
    throw refused({ pointer, code: problemCode("too_long"), params: { max: maxReasonLength } });
  return reason;
}

export function parseNoBody(body: unknown): void {
  if (body !== undefined) throw problem(422, "unknown_field");
}
