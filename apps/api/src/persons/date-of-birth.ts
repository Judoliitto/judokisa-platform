// When a date of birth may change (features/identity-accounts.md BR-ID-023, BR-ID-025), and the
// Person's version. A migrated Person may have no date. Until it is entered the person is treated
// as a minor (authorization.md §7) and their own requests answer 409 `date_of_birth_required`,
// except the few that sign in, show the account and enter the date (route `beforeDateOfBirth`).
import { ageOn } from "../principal.ts";

/** The Person's version for `If-Match` (api/conventions.md §7), derived from `updated_at`. */
export function personEtag(updatedAt: Date | null): string {
  return `"${String(updatedAt ? updatedAt.getTime() : 0)}"`;
}

/** The ages that change who may act for a person (hard rule 4). */
const AGE_LIMITS = [13, 18];

/**
 * Whether changing a date of birth that is set moves the person across 13 or 18 today, in either
 * direction. `today` is the Finnish date (`finnishToday`).
 */
export function crossesAgeLimit(from: string, to: string, today: string): boolean {
  const [before, after] = [ageOn(from, today) ?? 0, ageOn(to, today) ?? 0];
  return AGE_LIMITS.some((limit) => before >= limit !== after >= limit);
}
