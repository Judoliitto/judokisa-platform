// The body of addChild. Problems name fields and codes only, never the values.
import { dateOfBirthIssue } from "../accounts/signup.ts";
import { checkPersonField } from "../persons/profile-input.ts";
import { problem, problemCode, type FieldIssue } from "../problem.ts";

/** Personal data: never logged, and not saved with the idempotency key. */
export interface NewChild {
  readonly firstName: string;
  readonly lastName: string;
  /** ISO calendar date. */
  readonly dateOfBirth: string;
  readonly gender: string;
  readonly clubId: string | null;
}

const FIELDS = ["firstName", "lastName", "dateOfBirth", "gender", "clubId"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The child as typed, with extra spaces removed, or a thrown 422. `today` is the Finnish date. */
export function parseNewChild(body: unknown, today: string): NewChild {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw problem(422, "validation_failed", {
      errors: [{ pointer: "", code: problemCode("required") }],
    });
  const values = body as Record<string, unknown>;
  const unknown = Object.keys(values).filter((key) => !FIELDS.includes(key));
  if (unknown.length)
    throw problem(422, "unknown_field", {
      errors: unknown.map((key) => ({ pointer: "/" + key, code: problemCode("unknown_field") })),
    });

  const errors: FieldIssue[] = [];
  const text = (field: "firstName" | "lastName" | "gender"): string => {
    // A field that was not sent is missing, as an empty one is.
    const checked = checkPersonField(field, values[field] ?? null, today);
    if ("value" in checked) return checked.value ?? "";
    errors.push({ pointer: "/" + field, ...checked.issue });
    return "";
  };
  const firstName = text("firstName");
  const lastName = text("lastName");
  const { dateOfBirth } = values;
  const dateIssue = dateOfBirthIssue(dateOfBirth, today);
  if (dateIssue) errors.push(dateIssue);
  const gender = text("gender");
  const sentClub = values["clubId"] ?? null;
  const clubId = typeof sentClub === "string" ? sentClub.toLowerCase() : null;
  if (sentClub !== null && !UUID.test(clubId ?? ""))
    errors.push({ pointer: "/clubId", code: problemCode("invalid_value") });
  if (errors.length) throw problem(422, "validation_failed", { errors });
  return { firstName, lastName, dateOfBirth: dateOfBirth as string, gender, clubId };
}
