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

/** `Draft.clubId` when the entry is made without a club. */
export const NO_CLUB = "none";

/** One person's choices. Held in the page only: contact details never go into the address. */
export interface Draft {
  categoryId: string;
  weightClass: string;
  /** "" until chosen from several, NO_CLUB for none (BR-REG-005). */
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

/**
 * Nothing left to enter (BR-REG-010). A person with no categories at all, as when the date of
 * birth is missing, is not such a person.
 */
export function nothingLeft(person: RegistrationPerson): boolean {
  return person.categories.length > 0 && openCategories(person).length === 0;
}

/**
 * The caller when there is nobody else to register: the form then has no step for choosing
 * persons. `persons` is every page of the options.
 */
export function onlySelf(persons: readonly RegistrationPerson[]): RegistrationPerson | null {
  const [first] = persons;
  return persons.length === 1 && first?.relationship === "self" ? first : null;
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
    clubId: person.defaultClubId ?? (person.clubs.length > 1 ? "" : NO_CLUB),
    email: person.contact.email ?? "",
    phone: person.contact.phone ?? "",
    extras: {},
  };
}

/**
 * The starting choices with the user's changes. A chosen club that no longer counts gives way to
 * the starting one (BR-REG-005): a membership may have ended while the form was open, and with
 * one club left there is no list to choose again from.
 */
export function currentDraft(
  person: RegistrationPerson,
  categories: readonly Category[],
  changes: Partial<Draft> | undefined,
): Draft {
  const initial = initialDraft(person, categories);
  const draft = { ...initial, ...changes };
  const isChoice =
    person.clubs.length > 1 &&
    (draft.clubId === NO_CLUB
      ? person.relationship !== "club_representative"
      : person.clubs.some((club) => club.id === draft.clubId));
  return isChoice ? draft : { ...draft, clubId: initial.clubId };
}

/** A number as typed in Finnish or English: "1,5" or "1.5". */
export function decimal(text: string): number {
  return Number(text.trim().replace(",", "."));
}

export function isNumber(text: string): boolean {
  return Number.isFinite(decimal(text));
}

export type EmailProblem = "required" | "invalid";

/** A first check while typing; the server decides. */
export function emailProblem(email: string): EmailProblem | null {
  const value = email.trim();
  if (value === "") return "required";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : "invalid";
}

export type Problem =
  "dateOfBirth" | "club" | "category" | "weightClass" | "email" | `extra:${string}`;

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
  if (draft.clubId === "") problems.push("club");
  // Chosen earlier, but entered meanwhile (BR-REG-010).
  const isOpen = openCategories(person).some(({ categoryId }) => categoryId === draft.categoryId);
  const category = isOpen ? categories.find(({ id }) => id === draft.categoryId) : undefined;
  if (!category) problems.push("category");
  else if (category.weightClasses.length > 0 && !category.weightClasses.includes(draft.weightClass))
    problems.push("weightClass");
  if (emailProblem(draft.email)) problems.push("email");
  for (const field of extraFields) {
    // An unticked checkbox is an answer too (Q118).
    if (field.type === "checkbox") continue;
    const value = draft.extras[field.key];
    const text = typeof value === "string" ? value : "";
    if (text.trim() === "" ? field.required : field.type === "number" && !isNumber(text))
      problems.push(`extra:${field.key}`);
  }
  return problems;
}
