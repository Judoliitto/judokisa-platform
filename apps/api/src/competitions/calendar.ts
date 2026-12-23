// Calendar filters, pagination and registration rules (BR-CMP-001–003).
import { deadlinePassed } from "@judokisa/format";

export const LEVELS = [
  "SM",
  "NSM",
  "SC",
  "FJO",
  "KV",
  "StarttiCup",
  "Kata",
  "Team",
  "Muu",
] as const;
export type When = "upcoming" | "past";
export type PublicStatus = "published" | "cancelled" | "completed";
/** Every competition status (domain-model.md §4). */
export type CompetitionStatus = "draft" | PublicStatus;
export const COMPETITION_STATUSES: readonly CompetitionStatus[] = [
  "draft",
  "published",
  "cancelled",
  "completed",
];
export type RegistrationState = "not_open_yet" | "open" | "full" | "closed";

/** Finnish time: "today" for the lists and every date the UI shows (ux-brief.md §3). */
export const TIME_ZONE = "Europe/Helsinki";

export interface CalendarQuery {
  readonly when: When;
  readonly area: string | null;
  readonly level: string | null;
  /** First and last day of the month filter, inclusive. */
  readonly month: { readonly first: string; readonly last: string } | null;
  /** Search text, already folded (see `fold`). */
  readonly q: string | null;
  readonly limit: number;
  readonly after: CursorKey | null;
}

/** The sort key of the last item on the previous page. */
export interface CursorKey {
  readonly startsOn: string;
  readonly name: string;
  readonly id: string;
}

/** The calendar day of `at` in Finnish time, as YYYY-MM-DD. */
export function finnishDate(at: Date): string {
  // en-CA writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(at);
}

export interface RegistrationFacts {
  readonly status: string;
  readonly registrationOverride: string;
  readonly opensAt: Date | null;
  readonly closesAt: Date | null;
  readonly maxEntries: number | null;
  readonly registeredCount: number;
}

/**
 * features/competitions.md §3 "registration state", from domain-model.md §4
 * `registration_open(now)`. A missing opening time counts as already open, and a missing
 * closing time as not open; published competitions always have both (BR-CMP-020), so this
 * only matters for seeded and migrated data (open-questions.md Q95).
 */
export function registrationState(facts: RegistrationFacts, now: Date): RegistrationState {
  if (facts.status !== "published" || facts.registrationOverride === "closed") return "closed";
  const notYet =
    facts.registrationOverride === "none" && facts.opensAt !== null && now < facts.opensAt;
  if (notYet) return "not_open_yet";
  const open =
    facts.registrationOverride === "open" ||
    (facts.registrationOverride === "none" &&
      facts.closesAt !== null &&
      !deadlinePassed(facts.closesAt, now));
  if (!open) return "closed";
  return facts.maxEntries !== null && facts.registeredCount >= facts.maxEntries ? "full" : "open";
}

export interface CalendarEntry extends CursorKey, RegistrationFacts {
  readonly slug: string;
  readonly status: CompetitionStatus;
  readonly level: string;
  readonly area: string | null;
  readonly city: string | null;
  readonly endsOn: string;
}

/** The extra entry signals another page. Resume after the last visible entry. */
export function calendarPage(entries: readonly CalendarEntry[], limit: number, now: Date) {
  const page = entries.slice(0, limit);
  const last = page.at(-1);
  const nextKey =
    entries.length > limit && last
      ? { startsOn: last.startsOn, name: last.name, id: last.id }
      : null;
  const items = page.map((entry) => ({
    id: entry.id,
    slug: entry.slug,
    name: entry.name,
    status: entry.status,
    level: entry.level,
    area: entry.area,
    city: entry.city,
    startsOn: entry.startsOn,
    endsOn: entry.endsOn,
    registrationState: registrationState(entry, now),
    registrationOpensAt: entry.opensAt?.toISOString() ?? null,
    registrationClosesAt: entry.closesAt?.toISOString() ?? null,
  }));
  return { items, nextKey };
}
