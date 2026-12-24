// My people (features/delegations.md §5): the caller, the persons they act for and their own
// guardian requests. What may be done comes from the API's `actions` and `canCancel`, so there
// are no age or role rules here. Pure functions.
import type { components } from "@judokisa/api-client";
import { pathInLocale, type Locale } from "../i18n/locale.ts";

export type MyPeople = components["schemas"]["MyPeople"];
export type MyPerson = components["schemas"]["MyPerson"];
export type FamilyPerson = components["schemas"]["FamilyPerson"];
export type GuardianRequest = components["schemas"]["MyGuardianRequest"];

export function myPeoplePath(locale: Locale): string {
  return pathInLocale("/omat/henkilot", locale);
}

/** A profile of a person the caller acts for. */
export function personPath(personId: string, locale: Locale): string {
  return `${myPeoplePath(locale)}/${personId}`;
}

export function fullName({ firstName, lastName }: { firstName: string; lastName: string }) {
  return `${firstName} ${lastName}`;
}

/** A judo grade as its number and kind, e.g. "kyu6" → 6 and "kyu". */
export function gradeParts(grade: string | null): { kind: "kyu" | "dan"; number: number } | null {
  const match = /^(kyu|dan)(\d+)$/.exec(grade ?? "");
  return match ? { kind: match[1] as "kyu" | "dan", number: Number(match[2]) } : null;
}

/** What stepping down or cancelling came to, by the answer of `revokeDelegation`. */
export type RevokeOutcome = "done" | "changed" | "ended" | "refused" | "failed";

export function revokeOutcome(status: number): RevokeOutcome {
  if (status === 200) return "done";
  if (status === 412) return "changed";
  // Already ended, or no longer the caller's to see.
  if (status === 409 || status === 404) return "ended";
  if (status === 403) return "refused";
  return "failed";
}

/**
 * The message under `myPeople` for one part of stepping down (BR-ID-039). Every delegate may step
 * down, so each text names what the caller is to the person.
 */
export const stepDownText = (
  relationship: MyPerson["relationship"],
  part: "button" | "title" | "text" | "confirm" | "failed" | "done",
) => `stepDown.${relationship}.${part}` as const;
