// When an entry may be changed or withdrawn (features/registration.md BR-REG-017, BR-REG-019,
// BR-REG-020). Pure rules: the write operations refuse by them, and reading an entry tells by
// them what the caller may still do.
import { deadlinePassed } from "@judokisa/format";
import { finnishDate } from "../competitions/calendar.ts";

export interface DeadlineFacts {
  /** The entry's status. */
  readonly status: string;
  readonly competitionStatus: string;
  /** ISO dates. */
  readonly startsOn: string;
  readonly endsOn: string;
  /** When changes close: `changes_allowed_until`, or without one the closing time (Q129). */
  readonly changesCloseAt: Date | null;
}

export type Refusal = "competition_ended" | "invalid_status_change" | "changes_closed";

const final = ({ status }: DeadlineFacts) => status === "withdrawn" || status === "removed";
/** Also how long the waiting list is promoted automatically (BR-REG-015). */
export const changesOpen = (
  { changesCloseAt }: Pick<DeadlineFacts, "changesCloseAt">,
  now: Date,
): boolean => changesCloseAt !== null && !deadlinePassed(changesCloseAt, now);

/**
 * Why the entry can't be changed now, or null. `staff` are the competition's own staff and
 * Administrators, whom the deadlines don't bind (BR-REG-103). `contactOnly`: nothing but the
 * contact details changes.
 */
export function changeRefusal(
  facts: DeadlineFacts,
  staff: boolean,
  contactOnly: boolean,
  now: Date,
): Refusal | null {
  if (!staff && (facts.competitionStatus !== "published" || finnishDate(now) > facts.endsOn))
    return "competition_ended";
  if (final(facts)) return "invalid_status_change";
  return staff || contactOnly || changesOpen(facts, now) ? null : "changes_closed";
}

/** Why the entry can't be withdrawn now, or null. */
export function withdrawalRefusal(facts: DeadlineFacts, staff: boolean, now: Date): Refusal | null {
  if (facts.competitionStatus !== "published") return "competition_ended";
  if (final(facts)) return "invalid_status_change";
  const open =
    facts.status === "waitlisted" ? finnishDate(now) < facts.startsOn : changesOpen(facts, now);
  return staff || open ? null : "changes_closed";
}
