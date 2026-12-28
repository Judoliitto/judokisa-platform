// Which fields of a Person a caller sees and may change (features/identity-accounts.md BR-ID-022
// to BR-ID-025, BR-REC-010, authorization.md §6.2, §6.3 and §8). The router has already decided
// that the caller may see the person at all.
import {
  canViewContact,
  hasPersonCapability,
  isAdministratorOver,
  type Capability,
  type Principal,
} from "@judokisa/authz";
import type { AvatarName } from "./avatar.ts";
import { beltOf } from "./belt.ts";
import { crossesAgeLimit, personEtag } from "./date-of-birth.ts";

/** Fields that need `edit_identity`. */
export const IDENTITY_FIELDS = [
  "firstName",
  "lastName",
  "dateOfBirth",
  "gender",
  "nationality",
  "judoGrade",
] as const;
/** Fields that need `edit_contact`, shown only with `view_contact`. */
export const CONTACT_FIELDS = [
  "phone",
  "email",
  "defaultCategoryCode",
  "defaultWeightClass",
] as const;
/** Fields that need `edit_public_profile` (BR-REC-010), shown to everyone who sees the person. */
export const PUBLIC_PROFILE_FIELDS = ["avatar", "publicPageVisible"] as const;
export const PERSON_FIELDS = [
  ...IDENTITY_FIELDS,
  ...CONTACT_FIELDS,
  ...PUBLIC_PROFILE_FIELDS,
] as const;
/** Fields whose changes are audited with their values, whoever makes them. */
export const AUDITED_FIELDS = [...IDENTITY_FIELDS, ...PUBLIC_PROFILE_FIELDS] as const;
export type PersonField = (typeof PERSON_FIELDS)[number];

/** A Person as stored, with every field. Personal data: never logged, never sent as such. */
export interface PersonProfile {
  readonly id: string;
  readonly updatedAt: Date | null;
  readonly firstName: string;
  readonly lastName: string;
  /** ISO date; null only for a migrated person. */
  readonly dateOfBirth: string | null;
  readonly gender: string;
  readonly nationality: string;
  readonly judoGrade: string | null;
  readonly phone: string | null;
  /** The account's address for a person with an account, otherwise their own (BR-ID-024). */
  readonly email: string | null;
  readonly defaultCategoryCode: string | null;
  readonly defaultWeightClass: string | null;
  /** The ready-made avatar; null for initials (BR-REC-007). */
  readonly avatar: AvatarName | null;
  readonly publicPageVisible: boolean;
  readonly hasAccount: boolean;
}

export interface PersonClub {
  readonly id: string;
  readonly name: string;
  readonly status: string;
}

/** The fields a request changes, validated. */
export type PersonPatch = Partial<Pick<PersonProfile, PersonField>>;

type RefusalReason = "guardian_only" | "account_email" | "not_allowed";

function capabilityFor(field: PersonField): Capability {
  const isIn = (fields: readonly string[]) => fields.includes(field);
  if (isIn(IDENTITY_FIELDS)) return "edit_identity";
  return isIn(PUBLIC_PROFILE_FIELDS) ? "edit_public_profile" : "edit_contact";
}

/** Why the caller can't change the field, or null when they can. */
export function fieldRefusal(
  principal: Principal,
  person: Pick<PersonProfile, "id" | "dateOfBirth" | "hasAccount">,
  field: PersonField,
): RefusalReason | null {
  if (field === "email" && person.hasAccount) return "account_email";
  if (hasPersonCapability(principal, capabilityFor(field), person.id)) return null;
  if (principal.kind !== "account" || principal.personId !== person.id) return "not_allowed";
  // An empty date of birth is entered by the person at any age (BR-ID-023).
  return field === "dateOfBirth" && person.dateOfBirth === null ? null : "guardian_only";
}

/**
 * Whether only another Administrator may make the change of the date of birth (BR-ID-025). Nobody
 * moves themselves across 13 or 18, whatever their role (BR-ADM-009).
 */
export function needsAdministrator(
  principal: Principal,
  { id, dateOfBirth: current }: Pick<PersonProfile, "id" | "dateOfBirth">,
  patch: PersonPatch,
  today: string,
): boolean {
  const { dateOfBirth } = patch;
  if (current === null || !dateOfBirth) return false;
  return !isAdministratorOver(principal, id) && crossesAgeLimit(current, dateOfBirth, today);
}

/** The person as the caller may see them: a field outside their view is left out, never null. */
export function personView(
  principal: Principal,
  person: PersonProfile,
  clubs: readonly PersonClub[],
) {
  const fields: readonly PersonField[] = canViewContact(principal, person.id)
    ? PERSON_FIELDS
    : [...IDENTITY_FIELDS, ...PUBLIC_PROFILE_FIELDS];
  return {
    id: person.id,
    version: personEtag(person.updatedAt),
    ...Object.fromEntries(fields.map((field) => [field, person[field]])),
    // Also without an avatar: the choices are shown with the person's own belt.
    avatarBelt: beltOf(person.judoGrade),
    clubs,
    fieldRights: fields.map((field) => {
      const reason = fieldRefusal(principal, person, field);
      return { field, canEdit: reason === null, reason };
    }),
  };
}
