// The organizers' Competitors tab (features/registration-organizers.md BR-REG-101 to 104): the
// entries of listCompetitionEntries as rows of the competitor table, what the statuses and the
// free places mean for them, and an edit as what changed. Pure functions.
import type { components } from "@judokisa/api-client";
import { deadlinePassed } from "@judokisa/format";
import { byDefault, type CompetitorRow } from "./competitors.ts";
import { newEntry } from "./entry-submission.ts";
import { NO_CLUB, type Draft, type ExtraField } from "./registration.ts";

export type CompetitionEntry = components["schemas"]["CompetitionEntry"];
export type EntryStatus = components["schemas"]["EntryStatus"];
export type EntryFlag = components["schemas"]["EntryFlag"];
export type EntryPatch = components["schemas"]["EntryPatch"];

export type EntryRow = CompetitorRow & { readonly entry: CompetitionEntry };

/** The statuses in the order the choice lists them. The first three are always offered. */
export const STATUSES = [
  "registered",
  "waitlisted",
  "withdrawn",
  "pending_confirmation",
  "removed",
] as const satisfies readonly EntryStatus[];
const ALWAYS: readonly EntryStatus[] = ["registered", "waitlisted", "withdrawn"];

export const FLAGS = [
  "age",
  "gender",
  "dob_missing",
  "licence_invalid",
  "licence_unchecked",
  "extra_missing",
  "pending_confirmation",
] as const satisfies readonly EntryFlag[];

export function statusCounts(entries: readonly CompetitionEntry[]) {
  const counts = new Map<EntryStatus, number>();
  for (const { status } of entries) counts.set(status, (counts.get(status) ?? 0) + 1);
  return STATUSES.filter((status) => ALWAYS.includes(status) || counts.has(status)).map(
    (status) => ({ status, count: counts.get(status) ?? 0 }),
  );
}

/** The entries as table rows. `categoryIds` are the competition's, in display order. */
export function entryRows(
  entries: readonly CompetitionEntry[],
  categoryIds: readonly string[],
): EntryRow[] {
  return entries
    .map((entry) => ({
      id: entry.id,
      categoryId: entry.category.id,
      categoryOrder: categoryIds.indexOf(entry.category.id),
      categoryCode: entry.category.code,
      weightClass: entry.weightClass,
      participants: entry.participants.map((person) => ({
        firstName: person.firstName,
        lastName: person.lastName,
        nationality: person.nationality,
        club: person.club,
        grade: person.grade,
        birthYear: person.birthYear,
      })),
      entry,
    }))
    .sort(byDefault);
}

/**
 * The entries the caller may move to another class (BR-REG-115), as a set of IDs: registered and
 * waitlisted individual ones, for the competition's own staff and Administrators (`canEdit`, the
 * grants of `registration.move`) while the competition is neither completed nor cancelled.
 */
export function movableEntries(
  entries: readonly CompetitionEntry[],
  { canEdit, competitionStatus }: { canEdit: boolean; competitionStatus: string },
): ReadonlySet<string> {
  if (!canEdit || competitionStatus === "completed" || competitionStatus === "cancelled") {
    return new Set();
  }
  return new Set(
    entries
      .filter(
        ({ status, category, canChangeCategory }) =>
          (status === "registered" || status === "waitlisted") &&
          category.entryType === "individual" &&
          canChangeCategory,
      )
      .map(({ id }) => id),
  );
}

/**
 * The selection without what has left the list or can't be selected any more. The same set when
 * nothing has.
 */
export function stillSelected(
  selected: ReadonlySet<string>,
  selectable: ReadonlySet<string>,
): ReadonlySet<string> {
  const kept = [...selected].filter((id) => selectable.has(id));
  return kept.length === selected.size ? selected : new Set(kept);
}

/** The filters of the table that the tab's address can set, by their name in the address. */
const FILTER_PARAMS = { category: "sarja", weight: "paino" } as const;

/**
 * The query of the address of a Competitors tab filtered to a category, by its ID, and one of its
 * weight classes, e.g. "-34". Never anything about a person (BR-API-006).
 */
export function entryFilterQuery({
  categoryId,
  weightClass,
}: {
  categoryId: string;
  weightClass?: string;
}): string {
  return new URLSearchParams({
    [FILTER_PARAMS.category]: categoryId,
    ...(weightClass ? { [FILTER_PARAMS.weight]: weightClass } : {}),
  }).toString();
}

/** The table's filters as the address has them. The table ignores a value it doesn't offer. */
export function entryFilterChoices(search: URLSearchParams): Record<string, string> {
  return Object.fromEntries(
    Object.entries(FILTER_PARAMS).flatMap(([key, param]) => {
      const value = search.get(param);
      return value ? [[key, value]] : [];
    }),
  );
}

export const byQueue = (a: EntryRow, b: EntryRow) =>
  (a.entry.queuePosition ?? 0) - (b.entry.queuePosition ?? 0);

/** Ascending: the entries with the most flags first. */
export const byFlags = (a: EntryRow, b: EntryRow) =>
  b.entry.flags.length - a.entry.flags.length ||
  FLAGS.indexOf(a.entry.flags[0] ?? "age") - FLAGS.indexOf(b.entry.flags[0] ?? "age");

export const byContact = (a: EntryRow, b: EntryRow) =>
  (a.entry.contact.email ?? "").localeCompare(b.entry.contact.email ?? "", "fi");

interface Promotion {
  status: string;
  waitlistPromotion: "automatic" | "manual";
  changesAllowedUntil: string | null;
  registrationClosesAt: string | null;
}

/**
 * Whether staff promote by hand now (BR-REG-104, Q131): the competition is published, and it
 * promotes manually or its changes have closed (without a deadline at the closing time, Q129).
 * The API checks the same and answers 409 `automatic_promotion`.
 */
export function promotesByHand(competition: Promotion, now: string): boolean {
  if (competition.status !== "published") return false;
  if (competition.waitlistPromotion === "manual") return true;
  const closes = competition.changesAllowedUntil ?? competition.registrationClosesAt;
  return closes === null || deadlinePassed(new Date(closes), new Date(now));
}

/** The places in use and whether the competition, or an entry's category, has none left. */
export function places(
  entries: readonly CompetitionEntry[],
  competition: {
    maxEntries: number | null;
    categories: readonly { id: string; maxEntries: number | null }[];
  },
) {
  const registered = entries.filter(({ status }) => status === "registered");
  const free =
    competition.maxEntries === null
      ? null
      : Math.max(competition.maxEntries - registered.length, 0);
  return {
    registered: registered.length,
    free,
    isCategoryFull(categoryId: string): boolean {
      const max = competition.categories.find(({ id }) => id === categoryId)?.maxEntries;
      return (
        typeof max === "number" &&
        registered.filter(({ category }) => category.id === categoryId).length >= max
      );
    },
  };
}

/** Every page of the list (`limit=200`, then `nextCursor`), or null when a page fails. */
export async function everyPage<Item>(
  page: (
    cursor: string | undefined,
  ) => Promise<{ items: Item[]; nextCursor: string | null } | undefined>,
): Promise<Item[] | null> {
  const items: Item[] = [];
  let cursor: string | undefined;
  do {
    const answer = await page(cursor);
    if (!answer) return null;
    items.push(...answer.items);
    cursor = answer.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return items;
}

export function organizerDraft(entry: CompetitionEntry): Draft {
  return {
    categoryId: entry.category.id,
    weightClass: entry.weightClass ?? "",
    clubId: entry.club?.id ?? NO_CLUB,
    email: entry.contact.email ?? "",
    phone: entry.contact.phone ?? "",
    extras: Object.fromEntries(
      entry.extraValues.map(({ key, value }) => [
        key,
        typeof value === "number" ? String(value) : value,
      ]),
    ),
  };
}

/** Only what the organizer changed and may change (BR-REG-103), or null when nothing. */
export function organizerPatch(
  entry: CompetitionEntry,
  draft: Draft,
  extraFields: readonly ExtraField[],
  acceptWarnings: boolean,
): EntryPatch | null {
  // The request's values as the registration form builds them; the person takes no part.
  const person = { personId: entry.participants[0]?.personId ?? "" } as Parameters<
    typeof newEntry
  >[0]["person"];
  const before = newEntry({ person, draft: organizerDraft(entry) }, extraFields, false);
  const after = newEntry({ person, draft }, extraFields, false);
  const patch: Omit<EntryPatch, "acceptWarnings"> = {};
  if (entry.canChangeCategory) {
    if (after.categoryId !== before.categoryId) patch.categoryId = after.categoryId;
    // A kata or team category has no weight classes.
    if (after.weightClass && after.weightClass !== before.weightClass) {
      patch.weightClass = after.weightClass;
    }
    if (JSON.stringify(after.extraValues) !== JSON.stringify(before.extraValues)) {
      patch.extraValues = after.extraValues ?? [];
    }
  }
  if (entry.canChangeContact) {
    if (after.contactEmail !== before.contactEmail) patch.contactEmail = after.contactEmail;
    if (after.contactPhone !== before.contactPhone) {
      patch.contactPhone = after.contactPhone ?? null;
    }
  }
  return Object.keys(patch).length === 0 ? null : { ...patch, acceptWarnings };
}

/** What a failed promotion says, as a key of `manage.competitors.promote`. */
export function promotionFailure(status: number, code: string | undefined) {
  if (status === 412) return "conflict";
  if (code === "no_free_place") return "noFreePlace";
  if (code === "automatic_promotion") return "automatic";
  if (code === "invalid_status_change") return "statusChanged";
  if (code === "competition_ended") return "ended";
  return "failed";
}
