// The request bodies about claim invitations.
import { problem, problemCode, type FieldIssue } from "../problem.ts";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fieldsOf(body: unknown, allowed: readonly string[]): Record<string, unknown> {
  const record =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const unknown = Object.keys(record).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw problem(422, "unknown_field", {
      errors: unknown.map((key) => ({ pointer: "/" + key, code: problemCode("unknown_field") })),
    });
  }
  return record;
}

function requiredText(value: unknown, field: string, max: number): string {
  const refuse = (issue: Omit<FieldIssue, "pointer">) =>
    problem(422, "validation_failed", { errors: [{ pointer: "/" + field, ...issue }] });
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw refuse({ code: problemCode("required") });
  if (text.length > max) throw refuse({ code: problemCode("too_long"), params: { max } });
  return text;
}

export function parseClaimInvitation(body: unknown) {
  const { email: rawEmail, ...verification } = fieldsOf(body, ["email", "check", "checkNote"]);
  const email = requiredText(rawEmail, "email", 254);
  if (!EMAIL.test(email)) {
    throw problem(422, "validation_failed", {
      errors: [{ pointer: "/email", code: problemCode("invalid_email") }],
    });
  }
  return { email, verification };
}

/** `createAccount` takes this body or a first-time profile. */
export const hasClaimToken = (body: unknown): boolean =>
  typeof body === "object" && body !== null && Object.hasOwn(body, "claimInvitationToken");

export const parseClaimToken = (body: unknown): string =>
  requiredText(
    fieldsOf(body, ["claimInvitationToken"])["claimInvitationToken"],
    "claimInvitationToken",
    200,
  );
