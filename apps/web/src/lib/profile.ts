// The profile screen (features/identity-accounts.md §5 "My profile"): what is typed, what is
// sent to updatePerson and what a refusal means. Who may change what is the API's answer
// (fieldRights); nothing here looks at an age or a role. Pure, so it is tested without rendering.
import type { components } from "@judokisa/api-client";
import { defaultCategories } from "./default-categories.ts";

export type Person = components["schemas"]["Person"];
export type PersonPatch = components["schemas"]["PersonPatch"];
export type PersonField = components["schemas"]["PersonField"];
type Problem = components["schemas"]["Problem"];

export type TextField = Exclude<PersonField, "publicPageVisible">;

/**
 * The form's values: text, where "" is empty, and whether the public page is shown. The date is
 * d.m.yyyy, as the date field has it. An empty avatar is the initials.
 */
export type ProfileDraft = Record<TextField, string> & { publicPageVisible: boolean };

export function finnishDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${String(Number(day))}.${String(Number(month))}.${year ?? ""}`;
}

export function draftOf(person: Person): ProfileDraft {
  return {
    firstName: person.firstName,
    lastName: person.lastName,
    dateOfBirth: person.dateOfBirth ? finnishDate(person.dateOfBirth) : "",
    gender: person.gender,
    nationality: person.nationality,
    judoGrade: person.judoGrade ?? "",
    phone: person.phone ?? "",
    email: person.email ?? "",
    defaultCategoryCode: person.defaultCategoryCode ?? "",
    defaultWeightClass: person.defaultWeightClass ?? "",
    avatar: person.avatar ?? "",
    publicPageVisible: person.publicPageVisible,
  };
}

export function mayEdit(person: Person, field: PersonField): boolean {
  return person.fieldRights.some((right) => right.field === field && right.canEdit);
}

export function refusalReason(person: Person, field: PersonField) {
  return person.fieldRights.find((right) => right.field === field)?.reason ?? "not_allowed";
}

export type FieldError =
  "required" | "too_long" | "invalid_date" | "out_of_range" | "invalid_email" | "invalid_value";
export type FieldErrors = Partial<Record<PersonField, FieldError>>;

const NOT_EMPTIABLE = ["firstName", "lastName", "nationality"] as const;

/**
 * Only what differs from the person is sent, and only fields the caller may change, so that a
 * field that became read-only does not refuse the rest. Null when there is nothing to send.
 */
export function patchOf(
  person: Person,
  edits: Partial<ProfileDraft>,
  /** `isoFromFinnishDate` of packages/ui: null when the text is not a date. */
  isoFromFinnishDate: (text: string) => string | null,
): { patch: PersonPatch | null } | { errors: FieldErrors } {
  const before = draftOf(person);
  const patch: Record<string, string | boolean | null> = {};
  const errors: FieldErrors = {};
  for (const [name, typed] of Object.entries(edits)) {
    const field = name as PersonField;
    if (!mayEdit(person, field)) continue;
    if (typeof typed === "boolean") {
      if (typed !== before[field]) patch[field] = typed;
      continue;
    }
    const value = field === "nationality" ? typed.trim().toUpperCase() : typed.trim();
    if (value === before[field]) continue;
    if (field === "dateOfBirth") {
      const iso = isoFromFinnishDate(value);
      if (!value) errors[field] = "required";
      else if (!iso) errors[field] = "invalid_date";
      else if (iso !== person.dateOfBirth) patch[field] = iso;
    } else if (!value && NOT_EMPTIABLE.some((each) => each === field)) {
      errors[field] = "required";
    } else if (field === "nationality" && !/^[A-Z]{3}$/.test(value)) {
      errors[field] = "invalid_value";
    } else {
      patch[field] = value || null;
    }
  }
  if (Object.keys(errors).length > 0) return { errors };
  return { patch: Object.keys(patch).length > 0 ? patch : null };
}

const FIELD_ERRORS: readonly FieldError[] = [
  "required",
  "too_long",
  "invalid_date",
  "out_of_range",
  "invalid_email",
  "invalid_value",
];

/** The field errors of a 422; a code this screen does not know is "invalid_value". */
export function fieldErrors(problem: Problem | undefined): FieldErrors {
  return Object.fromEntries(
    (problem?.errors ?? []).map(({ pointer, code }) => [
      pointer.slice(1),
      FIELD_ERRORS.find((known) => known === code) ?? "invalid_value",
    ]),
  );
}

/**
 * The weight classes offered: those of the chosen category, or of all of them when the person
 * has no default category. A saved value outside them stays on the list.
 */
export function weightChoices(categoryCode: string, saved: string): string[] {
  const category = defaultCategories.find(({ code }) => code === categoryCode);
  const offered = category
    ? category.weightClasses
    : [...new Set(defaultCategories.flatMap(({ weightClasses }) => weightClasses))].sort(byWeight);
  return saved && !offered.includes(saved) ? [...offered, saved] : [...offered];
}

// Lightest first; "+100" after "-100".
function byWeight(a: string, b: string): number {
  return Math.abs(Number(a)) - Math.abs(Number(b)) || a.localeCompare(b);
}
