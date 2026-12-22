// The registration form (ux-brief.md F4, features/registration.md §5): what getRegistrationOptions
// answers and what the user has chosen so far. Pure functions, so they can be tested without
// rendering. Age and eligibility come from the API and are never worked out here.
import type { components } from "@judokisa/api-client";

export type RegistrationOptions = components["schemas"]["RegistrationOptions"];
export type RegistrationPerson = components["schemas"]["RegistrationPerson"];
export type ExtraField = RegistrationOptions["extraFields"][number];
export type Category = RegistrationOptions["categories"][number];

/** The registration tab's address, under the competition page's. */
export const REGISTRATION_SUBPAGE = "/ilmoittautuminen";

/** One person's choices. Held in the page only: contact details never go into the address. */
export interface Draft {
  categoryId: string;
  weightClass: string;
  /** "" for no club. */
  clubId: string;
  email: string;
  phone: string;
  /** By extra field key; a checkbox is a boolean, the others the typed or chosen text. */
  extras: Readonly<Record<string, string | boolean>>;
}

/** The categories the person has no entry in: one entry per category (BR-REG-010). */
export function openCategories(person: RegistrationPerson) {
  const entered = new Set(person.existingEntries.map((entry) => entry.categoryId));
  return person.categories.filter((choice) => !entered.has(choice.categoryId));
}

/** The saved default weight class when the category has that label (BR-REG-009), else none. */
export function weightFor(
  person: RegistrationPerson,
  categories: readonly Category[],
  categoryId: string,
): string {
  const label = person.proposedWeightClass;
  const category = categories.find(({ id }) => id === categoryId);
  return label !== null && category?.weightClasses.includes(label) ? label : "";
}

/**
 * Where the form starts: the proposed category, found by its ID and never by its place in the
 * list (Q123), the club when there is only one, and the pre-filled contact details.
 */
export function initialDraft(person: RegistrationPerson, categories: readonly Category[]): Draft {
  const proposed = openCategories(person).find(
    ({ categoryId }) => categoryId === person.proposedCategoryId,
  );
  const categoryId = proposed?.categoryId ?? "";
  return {
    categoryId,
    weightClass: weightFor(person, categories, categoryId),
    clubId: person.defaultClubId ?? "",
    email: person.contact.email ?? "",
    phone: person.contact.phone ?? "",
    extras: {},
  };
}

export type EmailProblem = "required" | "invalid";

/** A first check while typing; the server decides. */
export function emailProblem(email: string): EmailProblem | null {
  const value = email.trim();
  if (value === "") return "required";
  return /^[^\s@]+@[^\s@]+$/.test(value) ? null : "invalid";
}

export type Problem = "dateOfBirth" | "category" | "weightClass" | "email" | `extra:${string}`;

/** What is still needed before the person's entry can be sent (BR-REG-003, BR-REG-012). */
export function draftProblems(
  person: RegistrationPerson,
  draft: Draft,
  categories: readonly Category[],
  extraFields: readonly ExtraField[],
): Problem[] {
  // The caller can add the date of birth, so it is asked first (BR-REG-006).
  if (person.personVersion !== null) return ["dateOfBirth"];
  const problems: Problem[] = [];
  const category = categories.find(({ id }) => id === draft.categoryId);
  if (!category) problems.push("category");
  else if (category.weightClasses.length > 0 && !category.weightClasses.includes(draft.weightClass))
    problems.push("weightClass");
  if (emailProblem(draft.email)) problems.push("email");
  for (const field of extraFields) {
    // An unticked checkbox is an answer too (Q118).
    if (!field.required || field.type === "checkbox") continue;
    const value = draft.extras[field.key];
    if (typeof value !== "string" || value.trim() === "") problems.push(`extra:${field.key}`);
  }
  return problems;
}
