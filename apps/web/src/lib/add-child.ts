// "Add child" (features/delegations.md §5): what is sent to addChild, what its answers mean and
// what is carried to the page the user came from. No age or matching rules here: the API decides.
// Pure functions.
import type { components } from "@judokisa/api-client";
import { pathInLocale, type Locale } from "../i18n/locale.ts";
import { myPeoplePath } from "./my-people.ts";

export type NewChild = components["schemas"]["NewChild"];
export type AddChildResult = components["schemas"]["AddChildResult"];
type Problem = components["schemas"]["Problem"];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The form; with a competition's slug, the one that returns to its registration. */
export function addChildPath(locale: Locale, competition?: string): string {
  const path = `${myPeoplePath(locale)}/lisaa`;
  return competition === undefined ? path : `${path}/${competition}`;
}

/** Where the form leads back to: the registration it was opened from, or My people. */
export function addChildReturnPath(locale: Locale, competition: string | undefined): string {
  return competition !== undefined && SLUG.test(competition)
    ? pathInLocale(`/kilpailut/${competition}/ilmoittautuminen`, locale)
    : myPeoplePath(locale);
}

export interface ChildDraft {
  readonly firstName: string;
  readonly lastName: string;
  /** As typed, d.m.yyyy. */
  readonly dateOfBirth: string;
  /** "" until chosen. */
  readonly gender: string;
  /** "" for no club. */
  readonly clubId: string;
}

export type ChildField = keyof ChildDraft;
export type ChildFieldError =
  | "required"
  | "too_long"
  | "invalid_date"
  | "out_of_range"
  | "invalid_value"
  | "club_not_approved"
  | "child_not_minor";
export type ChildErrors = Partial<Record<ChildField, ChildFieldError>>;

/** The API's limit on a name. */
export const MAX_NAME = 100;

export function newChild(
  draft: ChildDraft,
  /** `isoFromFinnishDate` of packages/ui: null when the text is not a date. */
  isoFromFinnishDate: (text: string) => string | null,
): { body: NewChild } | { errors: ChildErrors } {
  const firstName = draft.firstName.trim();
  const lastName = draft.lastName.trim();
  const typedDate = draft.dateOfBirth.trim();
  const dateOfBirth = isoFromFinnishDate(typedDate);
  const gender = (["woman", "man", "unspecified"] as const).find((each) => each === draft.gender);
  const errors: ChildErrors = {};
  if (!firstName) errors.firstName = "required";
  else if (firstName.length > MAX_NAME) errors.firstName = "too_long";
  if (!lastName) errors.lastName = "required";
  else if (lastName.length > MAX_NAME) errors.lastName = "too_long";
  if (!typedDate) errors.dateOfBirth = "required";
  else if (!dateOfBirth) errors.dateOfBirth = "invalid_date";
  if (!gender) errors.gender = "required";
  if (!dateOfBirth || !gender || Object.keys(errors).length > 0) return { errors };
  return {
    body: { firstName, lastName, dateOfBirth, gender, clubId: draft.clubId || null },
  };
}

export interface SentKey {
  readonly key: string;
  readonly body: string;
}

/** The same Idempotency-Key for as long as the same data is sent; a new one for new data. */
export function keyFor(sent: SentKey | null, body: NewChild, newKey: () => string): SentKey {
  const text = JSON.stringify(body);
  return sent?.body === text ? sent : { key: newKey(), body: text };
}

export type ChildFailure =
  "unclear" | "alreadyGuardian" | "adultsOnly" | "ended" | "tooMany" | "other";

export type ChildRefusal = { errors: ChildErrors } | { failure: ChildFailure };

const FIELDS: readonly ChildField[] = ["firstName", "lastName", "dateOfBirth", "gender", "clubId"];
const FIELD_ERRORS: readonly ChildFieldError[] = [
  "required",
  "too_long",
  "invalid_date",
  "out_of_range",
  "invalid_value",
  "club_not_approved",
];

/** What a refusal of addChild means for the form. */
export function childRefusal(status: number, problem: Problem | undefined): ChildRefusal {
  switch (problem?.code) {
    case "child_not_minor":
      return { errors: { dateOfBirth: "child_not_minor" } };
    case "delegate_too_young":
      return { failure: "adultsOnly" };
    case "match_unclear":
      return { failure: "unclear" };
    case "already_guardian":
      return { failure: "alreadyGuardian" };
    case "delegation_ended":
      return { failure: "ended" };
  }
  if (status === 429) return { failure: "tooMany" };
  const errors: ChildErrors = {};
  for (const { pointer, code } of problem?.errors ?? []) {
    const field = FIELDS.find((each) => `/${each}` === pointer);
    if (field) errors[field] = FIELD_ERRORS.find((known) => known === code) ?? "invalid_value";
  }
  return Object.keys(errors).length > 0 ? { errors } : { failure: "other" };
}

/** A child just added, or asked for. The name is what the API answered. */
export interface Added {
  readonly outcome: "created" | "requested";
  readonly name: string;
}

/**
 * Carried in the browser history, never in an address: names don't go into addresses. It holds
 * the account it belongs to, so that another user of the same tab is not shown it.
 */
export interface FamilyState {
  readonly accountId: string;
  /** The persons chosen for a registration. */
  readonly chosen?: readonly string[];
  readonly added?: Added;
}

export function addedChild(accountId: string, result: AddChildResult, chosen: readonly string[]) {
  if (result.outcome === "created") {
    const { id, firstName, lastName } = result.person.person;
    return {
      accountId,
      chosen: [...chosen, id],
      added: { outcome: "created", name: `${firstName} ${lastName}` },
    } satisfies FamilyState;
  }
  const { firstName, lastName } = result.request;
  return {
    accountId,
    chosen,
    added: { outcome: "requested", name: `${firstName} ${lastName}` },
  } satisfies FamilyState;
}

export function readFamilyState(state: unknown, accountId: string): FamilyState | null {
  if (typeof state !== "object" || state === null) return null;
  const value = state as FamilyState;
  return value.accountId === accountId ? value : null;
}
