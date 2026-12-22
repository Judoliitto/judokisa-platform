// Category eligibility, order and proposal (features/registration.md BR-REG-006–008,
// domain-model.md §11). Eligibility never blocks an entry: it only gives warnings.

export interface PersonFacts {
  /** ISO date, null when missing (BR-REG-006). Only the birth year decides eligibility. */
  readonly dateOfBirth: string | null;
  /** `man`, `woman` or `unspecified`. */
  readonly gender: string;
}

export interface CategoryFacts {
  readonly id: string;
  readonly code: string;
  readonly minAge: number | null;
  readonly maxAge: number | null;
  /** `men`, `women` or `both`. */
  readonly gender: string;
}

/** The eligibility warnings of openapi `EntryWarning`. They never tell the person's age. */
export type EligibilityWarning =
  | {
      readonly code: "age_ineligible";
      readonly params: {
        readonly minAge: number | null;
        readonly maxAge: number | null;
        readonly year: number;
      };
    }
  | { readonly code: "gender_ineligible"; readonly params: { readonly gender: string } }
  | { readonly code: "date_of_birth_missing" };

export interface Eligibility {
  /**
   * False needs `acceptWarnings` (BR-REG-007). Null when only the missing date of birth leaves
   * it open, which needs no acceptance.
   */
  readonly eligible: boolean | null;
  readonly warnings: readonly EligibilityWarning[];
}

/** `competitionYear` is the year of the competition's `starts_on`. */
export function eligibility(
  person: PersonFacts,
  category: CategoryFacts,
  competitionYear: number,
): Eligibility {
  const { minAge, maxAge, gender } = category;
  const warnings: EligibilityWarning[] = [];
  if (person.dateOfBirth === null) {
    warnings.push({ code: "date_of_birth_missing" });
  } else {
    const age = competitionYear - Number(person.dateOfBirth.slice(0, 4));
    if ((minAge !== null && age < minAge) || (maxAge !== null && age > maxAge))
      warnings.push({ code: "age_ineligible", params: { minAge, maxAge, year: competitionYear } });
  }
  const genderEligible =
    gender === "both" ||
    (gender === "men" && person.gender === "man") ||
    (gender === "women" && person.gender === "woman");
  if (!genderEligible) warnings.push({ code: "gender_ineligible", params: { gender } });

  if (!warnings.length) return { eligible: true, warnings };
  const unknown = warnings.every(({ code }) => code === "date_of_birth_missing");
  return { eligible: unknown ? null : false, warnings };
}

export interface CategoryChoice extends Eligibility {
  readonly categoryId: string;
}

/**
 * The categories to choose from, eligible ones first, and the proposal (BR-REG-008).
 * `categories` are the competition's individual categories in display order.
 */
export function categoryChoices(
  person: PersonFacts & { readonly defaultCategoryCode: string | null },
  categories: readonly CategoryFacts[],
  competitionYear: number,
): { choices: CategoryChoice[]; proposedCategoryId: string | null } {
  const rated = categories.map((category) => ({
    category,
    choice: { categoryId: category.id, ...eligibility(person, category, competitionYear) },
  }));
  const eligible = rated.filter(({ choice }) => choice.eligible === true);
  const others = rated.filter(({ choice }) => choice.eligible !== true);

  const candidates = eligible.map(({ category }) => category);
  const lowestMaxAge = Math.min(...candidates.map(({ maxAge }) => maxAge ?? Infinity));
  const proposed =
    candidates.find(({ code }) => code === person.defaultCategoryCode) ??
    candidates.find(({ maxAge }) => (maxAge ?? Infinity) === lowestMaxAge);
  return {
    choices: [...eligible, ...others].map(({ choice }) => choice),
    proposedCategoryId: proposed?.id ?? null,
  };
}
