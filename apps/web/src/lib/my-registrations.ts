// My registrations (features/registration.md §5, BR-REG-017, 019, 022): the entries grouped by
// competition, and an entry as the form's draft and back as what changed. Pure functions.
import type { components } from "@judokisa/api-client";
import { pathInLocale, type Locale } from "../i18n/locale.ts";
import { newEntry } from "./entry-submission.ts";
import {
  NO_CLUB,
  type Draft,
  type RegistrationOptions,
  type RegistrationPerson,
} from "./registration.ts";

export type Entry = components["schemas"]["Entry"];
export type EntryPatch = components["schemas"]["EntryPatch"];

export function myRegistrationsPath(locale: Locale): string {
  return pathInLocale("/omat/ilmoittautumiset", locale);
}

/** "Eetu Lehtinen", or both names of a kata pair. */
export function participantNames({ participants }: Entry): string {
  return participants.map(({ firstName, lastName }) => `${firstName} ${lastName}`).join(" & ");
}

/** Whether there is anything the change form can do for the caller. */
export function mayChange(entry: Entry): boolean {
  if (entry.category.entryType !== "individual") return false;
  return entry.canChangeCategory || (entry.canChangeContact && entry.contact !== undefined);
}

/** Why the change page has nothing to change, as a key of `myRegistrations`. */
export function noChangeReason({ status, competition }: Entry) {
  if (status === "withdrawn") return "entryWithdrawn";
  if (status === "removed") return "entryRemoved";
  if (competition.status === "cancelled") return "cancelled";
  if (competition.status === "completed") return "competitionEnded";
  return "changesClosed";
}

/** Neither withdrawn nor removed. */
export function isInForce({ status }: Entry): boolean {
  return status !== "withdrawn" && status !== "removed";
}

export interface CompetitionGroup {
  readonly competition: Entry["competition"];
  readonly entries: readonly Entry[];
}

/** One group per competition, in the order given. */
export function byCompetition(entries: readonly Entry[]): CompetitionGroup[] {
  const groups = new Map<string, { competition: Entry["competition"]; entries: Entry[] }>();
  for (const entry of entries) {
    const group = groups.get(entry.competitionId);
    if (group) group.entries.push(entry);
    else groups.set(entry.competitionId, { competition: entry.competition, entries: [entry] });
  }
  return [...groups.values()];
}

/** What a competition's card says of changing its entries. Null when there is nothing to say. */
export function changeState({ competition, entries }: CompetitionGroup) {
  if (competition.status === "cancelled") return "cancelled";
  const active = entries.filter(isInForce);
  if (active.length === 0 || competition.status !== "published") return null;
  if (!active.some((entry) => entry.canChangeCategory)) return "closed";
  return competition.changesAllowedUntil === null ? null : "open";
}

export function draftOf(entry: Entry): Draft {
  return {
    categoryId: entry.categoryId,
    weightClass: entry.weightClass ?? "",
    clubId: entry.clubId ?? NO_CLUB,
    email: entry.contact?.email ?? "",
    phone: entry.contact?.phone ?? "",
    extras: Object.fromEntries(
      entry.extraValues.map(({ key, value }) => [
        key,
        typeof value === "number" ? String(value) : value,
      ]),
    ),
  };
}

/**
 * The person as the form for an existing entry shows them: its own category can be kept, the
 * club can't be changed, and nothing is proposed. A full category refuses the change instead of
 * offering its waiting list (AC-REG-015).
 */
export function personForEntry(person: RegistrationPerson, entry: Entry): RegistrationPerson {
  return {
    ...person,
    existingEntries: person.existingEntries.filter(({ entryId }) => entryId !== entry.id),
    clubs: entry.club ? [entry.club] : [],
    categories: person.categories.map((category) => ({ ...category, wouldWaitlist: false })),
    proposedCategoryId: null,
    personVersion: null,
  };
}

/** Only what the user changed, or null when nothing. */
export function entryPatch(
  entry: Entry,
  person: RegistrationPerson,
  draft: Draft,
  extraFields: RegistrationOptions["extraFields"],
  acceptWarnings: boolean,
): EntryPatch | null {
  const before = newEntry({ person, draft: draftOf(entry) }, extraFields, false);
  const after = newEntry({ person, draft }, extraFields, false);
  const patch: Omit<EntryPatch, "acceptWarnings"> = {};
  if (after.categoryId !== before.categoryId) patch.categoryId = after.categoryId;
  if (after.weightClass !== before.weightClass) patch.weightClass = after.weightClass;
  if (after.contactEmail !== before.contactEmail) patch.contactEmail = after.contactEmail;
  if (after.contactPhone !== before.contactPhone) patch.contactPhone = after.contactPhone ?? null;
  // An unticked checkbox answers a field added after the entry was made, so it is sent as well.
  const isMissing = entry.warnings.some(({ code }) => code === "extra_missing");
  if (
    entry.canChangeCategory &&
    after.extraValues &&
    (isMissing || JSON.stringify(after.extraValues) !== JSON.stringify(before.extraValues))
  )
    patch.extraValues = after.extraValues;
  return Object.keys(patch).length === 0 ? null : { ...patch, acceptWarnings };
}

/** The new category doesn't fit the person, which the user must accept (BR-REG-007). */
export function movesToIneligible(
  entry: Entry,
  person: RegistrationPerson,
  { categoryId }: Draft,
): boolean {
  if (categoryId === entry.categoryId) return false;
  return person.categories.find((each) => each.categoryId === categoryId)?.eligible === false;
}
