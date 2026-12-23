// The contact details pre-filled on a new entry (features/registration.md BR-REG-011, Q88, Q121).
import { ageOn } from "../principal.ts";

/** Personal data: never logged. */
export interface ContactDetails {
  readonly email: string | null;
  readonly phone: string | null;
}

export interface ContactFacts {
  /** ISO date. A person without one counts as a minor. */
  readonly dateOfBirth: string | null;
  /** Whether the registrant may see the person's contact details (authorization.md §8). */
  readonly mayViewContact: boolean;
  /** The person's own: their account's email, or the one on their Person without an account. */
  readonly own: ContactDetails;
  /** Effective guardians only, the registrant first when they are one (Q119). */
  readonly guardians: readonly ContactDetails[];
  /** The registrant's own; the same as `own` when registering themselves. */
  readonly registrant: ContactDetails;
}

/**
 * Email and phone come from the same person. A registrant who may not see a minor's details gets
 * their own, decided before looking at the minor's, so the answer doesn't tell whether those
 * exist (Q121). Both are null when a minor whose details they may see has no email to pre-fill.
 * `today` is the Finnish date (`finnishToday`).
 */
export function prefilledContact(facts: ContactFacts, today: string): ContactDetails {
  if (!facts.mayViewContact) return facts.registrant;
  const age = ageOn(facts.dateOfBirth, today);
  if (age !== null && age >= 18) return facts.registrant;
  return (
    [facts.own, ...facts.guardians].find(({ email }) => email !== null) ?? {
      email: null,
      phone: null,
    }
  );
}
