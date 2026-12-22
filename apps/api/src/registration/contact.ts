// The contact details pre-filled on a new entry (features/registration.md BR-REG-011, Q88).
import { ageOn } from "../principal.ts";

/** Personal data: never logged. */
export interface ContactDetails {
  readonly email: string | null;
  readonly phone: string | null;
}

export interface ContactFacts {
  /** ISO date. A person without one counts as a minor. */
  readonly dateOfBirth: string | null;
  /** The person's own: their account's email, or the one on their Person without an account. */
  readonly own: ContactDetails;
  /** Effective guardians only, the registrant first when they are one (Q119). */
  readonly guardians: readonly ContactDetails[];
  /** The registrant's own; the same as `own` when registering themselves. */
  readonly registrant: ContactDetails;
}

/**
 * Email and phone come from the same person. Both are null when a minor has no email to
 * pre-fill, and the registrant types a parent's. `today` is the Finnish date (`finnishToday`).
 * The caller must hide details the registrant may not see (authorization.md §8).
 */
export function prefilledContact(facts: ContactFacts, today: string): ContactDetails {
  const age = ageOn(facts.dateOfBirth, today);
  if (age !== null && age >= 18) return facts.registrant;
  return (
    [facts.own, ...facts.guardians].find(({ email }) => email !== null) ?? {
      email: null,
      phone: null,
    }
  );
}
