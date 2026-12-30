import { problemCode, type FieldIssue } from "./problem.ts";
import { isStorableText } from "./search.ts";

const methods = ["club", "phone", "in_person", "other"] as const;
const maxNoteLength = 1000;

export interface VerificationCheck {
  readonly check: (typeof methods)[number];
  readonly checkNote?: string;
}

type Validation =
  | { readonly ok: true; readonly value?: VerificationCheck }
  | { readonly ok: false; readonly errors: readonly FieldIssue[] };

/** BR-ADM-023 and BR-ADM-027. The caller supplies whether they are acting as an Administrator. */
export function validateVerificationCheck(
  fields: Readonly<Record<string, unknown>>,
  required: boolean,
): Validation {
  const { check, checkNote } = fields;
  if (!required) {
    const errors = ["check", "checkNote"]
      .filter((name) => Object.hasOwn(fields, name))
      .map((name) => ({ pointer: `/${name}`, code: problemCode("invalid_value") }));
    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  const method = methods.find((method) => method === check);
  if (method === undefined) {
    return {
      ok: false,
      errors: [
        {
          pointer: "/check",
          code: problemCode(check === undefined || check === "" ? "required" : "invalid_value"),
        },
      ],
    };
  }
  if (checkNote !== undefined && (typeof checkNote !== "string" || !isStorableText(checkNote))) {
    return { ok: false, errors: [{ pointer: "/checkNote", code: problemCode("invalid_value") }] };
  }
  if (checkNote !== undefined && Array.from(checkNote).length > maxNoteLength) {
    return {
      ok: false,
      errors: [
        {
          pointer: "/checkNote",
          code: problemCode("too_long"),
          params: { max: maxNoteLength },
        },
      ],
    };
  }
  const note = checkNote?.trim();
  if (method === "other" && !note) {
    return { ok: false, errors: [{ pointer: "/checkNote", code: problemCode("required") }] };
  }
  return { ok: true, value: { check: method, ...(note ? { checkNote: note } : {}) } };
}
