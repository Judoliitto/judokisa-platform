// The body of updatePerson. Problems name fields and codes only, never the values.
import { dateOfBirthIssue, genders } from "../accounts/signup.ts";
import { problem, problemCode, type FieldIssue } from "../problem.ts";
import { AVATAR_NAMES } from "./avatar.ts";
import { PERSON_FIELDS, type PersonField, type PersonPatch } from "./profile.ts";

const GRADES: readonly string[] = [
  ...[6, 5, 4, 3, 2, 1].map((kyu) => `kyu${String(kyu)}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((dan) => `dan${String(dan)}`),
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Issue = { readonly issue: Omit<FieldIssue, "pointer"> };
type Checked = { readonly value: string | null } | Issue;
type Check = (value: unknown) => Checked;
type TextField = Exclude<PersonField, "publicPageVisible">;

const required: Issue = { issue: { code: problemCode("required") } };
const invalid: Issue = { issue: { code: problemCode("invalid_value") } };

/** Trimmed text of at most `max` characters that the database can store. */
const text =
  (max: number): Check =>
  (value) => {
    if (typeof value !== "string" || !value.isWellFormed() || value.includes("\0")) return invalid;
    const trimmed = value.trim();
    return Array.from(trimmed).length > max
      ? { issue: { code: problemCode("too_long"), params: { max } } }
      : { value: trimmed };
  };
const matching =
  (check: Check, accepts: (value: string) => boolean, otherwise: Checked = invalid): Check =>
  (value) => {
    const checked = check(value);
    return "value" in checked && !accepts(checked.value ?? "") ? otherwise : checked;
  };
const optional =
  (check: Check): Check =>
  (value) =>
    value === null ? { value } : check(value);
const needed =
  (check: Check): Check =>
  (value) =>
    value === null || (typeof value === "string" && !value.trim()) ? required : check(value);

/** One space between the parts of a name, as at sign-up. */
const name = needed((value) =>
  text(100)(typeof value === "string" ? value.replace(/\s+/g, " ") : value),
);

const checks = (today: string): Record<TextField, Check> => ({
  firstName: name,
  lastName: name,
  dateOfBirth: (value) => {
    const issue = dateOfBirthIssue(value, today);
    return issue ? { issue: { code: issue.code } } : { value: value as string };
  },
  gender: needed(matching(text(20), (value) => (genders as readonly string[]).includes(value))),
  nationality: needed(matching(text(3), (value) => /^[A-Z]{3}$/.test(value))),
  judoGrade: optional(matching(text(5), (value) => GRADES.includes(value))),
  phone: (value) => {
    const checked = optional(text(40))(value);
    return "value" in checked ? { value: checked.value || null } : checked;
  },
  email: optional(
    matching(text(254), (value) => EMAIL.test(value), {
      issue: { code: problemCode("invalid_email") },
    }),
  ),
  defaultCategoryCode: optional(matching(text(20), (value) => /^[A-Za-z0-9-]+$/.test(value))),
  defaultWeightClass: optional(
    matching(text(20), (value) => /^(open|[-+]\d{1,3}(\.\d)?)$/.test(value)),
  ),
  avatar: (value) =>
    value === null || AVATAR_NAMES.some((name) => name === value)
      ? { value: value as string | null }
      : invalid,
});

function checkVisible(value: unknown): { readonly value: boolean } | Issue {
  if (value === null) return required;
  return typeof value === "boolean" ? { value } : invalid;
}

/** One field on its own, for a new Person. */
export function checkPersonField(field: TextField, value: unknown, today: string): Checked {
  return checks(today)[field](value);
}

/** The valid changes, or a thrown 422. `today` is the Finnish date. */
export function parsePersonPatch(body: unknown, today: string): PersonPatch {
  if (!body || typeof body !== "object" || Array.isArray(body) || !Object.keys(body).length) {
    throw problem(422, "validation_failed", {
      errors: [{ pointer: "", code: problemCode("required") }],
    });
  }
  const sent = Object.entries(body);
  const unknown = sent.filter(([key]) => !(PERSON_FIELDS as readonly string[]).includes(key));
  if (unknown.length > 0) {
    throw problem(422, "unknown_field", {
      errors: unknown.map(([key]) => ({
        pointer: "/" + key,
        code: problemCode("unknown_field"),
      })),
    });
  }
  const check = checks(today);
  const errors: FieldIssue[] = [];
  const patch: Record<string, string | boolean | null> = {};
  for (const [key, value] of sent) {
    const field = key as PersonField;
    const checked = field === "publicPageVisible" ? checkVisible(value) : check[field](value);
    if ("issue" in checked) errors.push({ pointer: "/" + key, ...checked.issue });
    else patch[key] = checked.value;
  }
  if (errors.length > 0) throw problem(422, "validation_failed", { errors });
  return patch;
}
