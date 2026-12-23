// Sending the registration form (features/registration.md §5 "Review" and "Confirmation"): the
// createEntries request and what its answer means. Pure functions, tested without rendering.
import type { components } from "@judokisa/api-client";
import {
  NO_CLUB,
  decimal,
  type Draft,
  type ExtraField,
  type RegistrationPerson,
} from "./registration.ts";

export type NewEntry = components["schemas"]["NewEntry"];
export type EntryItemResult = components["schemas"]["EntryItemResult"];
export type EntryWarning = components["schemas"]["Warning"];
type Problem = components["schemas"]["Problem"];

export interface PersonDraft {
  readonly person: RegistrationPerson;
  readonly draft: Draft;
}

/** One person's entry as it was sent, with the answer to it. */
export interface SentEntry extends PersonDraft {
  readonly result: EntryItemResult;
}

export function newEntry(
  { person, draft }: PersonDraft,
  extraFields: readonly ExtraField[],
  acceptWarnings: boolean,
): NewEntry {
  return {
    personId: person.personId,
    categoryId: draft.categoryId,
    weightClass: draft.weightClass,
    clubId: draft.clubId === NO_CLUB ? null : draft.clubId,
    contactEmail: draft.email.trim(),
    contactPhone: draft.phone.trim() || null,
    extraValues: extraFields.flatMap((field): components["schemas"]["ExtraValue"][] => {
      const value = draft.extras[field.key];
      // An unticked checkbox is an answer (Q118).
      if (field.type === "checkbox") return [{ key: field.key, value: value === true }];
      if (typeof value !== "string" || value.trim() === "") return [];
      return [{ key: field.key, value: field.type === "number" ? decimal(value) : value.trim() }];
    }),
    acceptWarnings,
  };
}

/** The person doesn't fit the category, which the registrant must accept (BR-REG-007). */
export function needsAcceptance(result: EntryItemResult): boolean {
  return (result.warnings ?? []).some(
    ({ code }) => code === "age_ineligible" || code === "gender_ineligible",
  );
}

export type FailureReason =
  | "alreadyEntered"
  | "clubChanged"
  | "notAllowed"
  | "notAccepted"
  | "emailInvalid"
  | "phoneInvalid"
  | "categoryChanged"
  | "extrasInvalid"
  | "categoryFull"
  | "changesClosed"
  | "ended"
  | "statusChanged"
  | "other";

/** Why one entry was not saved, as a key of `registration.failure`. */
export function failureReason(problem: Problem | undefined): FailureReason {
  switch (problem?.code) {
    case "already_entered":
      return "alreadyEntered";
    case "club_not_a_membership":
      return "clubChanged";
    case "not_found":
      return "notAllowed";
    case "eligibility_warning":
      return "notAccepted";
    case "category_full":
      return "categoryFull";
    case "changes_closed":
      return "changesClosed";
    case "competition_ended":
      return "ended";
    case "invalid_status_change":
      return "statusChanged";
  }
  const pointers = (problem?.errors ?? []).map(({ pointer }) => pointer);
  const names = (field: string) => pointers.some((pointer) => pointer.split("/").includes(field));
  if (names("categoryId") || names("weightClass")) return "categoryChanged";
  if (names("contactEmail")) return "emailInvalid";
  if (names("contactPhone")) return "phoneInvalid";
  if (names("extraValues")) return "extrasInvalid";
  return "other";
}
