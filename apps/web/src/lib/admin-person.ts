// A person's page for Administrators (features/admin.md §4 and §5): what a new date of birth
// changes (BR-ADM-006), and the change history as rows (BR-ADM-007, BR-ADM-014). Pure, so it is
// tested without rendering. Nothing here decides a right: the API does, on every request.
import type { components } from "@judokisa/api-client";
import type { PersonField } from "./profile.ts";

export type UserPage = components["schemas"]["UserPage"];
export type UserLink = components["schemas"]["UserLink"];
export type HistoryEntry = components["schemas"]["UserHistoryEntry"];
type DelegationType = components["schemas"]["DelegationType"];

/**
 * Full years on the day, as the API counts them (ageOn in apps/api/src/principal.ts). Both dates
 * are "yyyy-mm-dd". Outside leap years, 29 February's birthday is 28 February (Q42).
 */
export function ageOn(dateOfBirth: string, today: string): number {
  const year = Number(today.slice(0, 4));
  const years = year - Number(dateOfBirth.slice(0, 4));
  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDay = dateOfBirth.slice(5);
  const birthday = monthDay === "02-29" && !isLeapYear ? "02-28" : monthDay;
  return today.slice(5) < birthday ? years - 1 : years;
}

/** The age groups of the guardian rules (hard rule 4): under 13, 13 to 17, and 18 or older. */
export type AgeGroup = "child" | "teen" | "adult";

const groupOf = (age: number): AgeGroup => (age < 13 ? "child" : age < 18 ? "teen" : "adult");

export interface AgeChange {
  /** Null when the date of birth was missing: the person counted as a minor. */
  from: AgeGroup | null;
  to: AgeGroup;
}

/**
 * The change that a new date of birth makes across 13 or 18 today, or null when it makes none.
 * Without an earlier date the person counted as a minor, so only becoming an adult is a change,
 * and only for guardians who lose their rights.
 */
export function ageChange(
  { person, delegates }: Pick<UserPage, "delegates"> & { person: { dateOfBirth: string | null } },
  next: string,
  today: string,
): AgeChange | null {
  const to = groupOf(ageOn(next, today));
  if (person.dateOfBirth === null) {
    return to === "adult" && activeOf(delegates, "guardian").length > 0 ? { from: null, to } : null;
  }
  const from = groupOf(ageOn(person.dateOfBirth, today));
  return from === to ? null : { from, to };
}

export const activeOf = (links: readonly UserLink[], type: DelegationType): UserLink[] =>
  links.filter((link) => link.type === type && link.status === "active");

export type AgePoint =
  | "guardiansEnd"
  | "noGuardians"
  | "decidesAlone"
  | "coachesStay"
  | "needsLogin"
  | "guardiansReturn"
  | "helpersEnd"
  | "ownLogin"
  | "ownChoices"
  | "guardiansStay"
  | "guardianDecides"
  | "entriesStay";

/** What the confirmation says, in order (BR-ADM-006, BR-ID-041, BR-ID-042, BR-REG-102). */
export function agePoints({ from, to }: AgeChange, page: UserPage): AgePoint[] {
  const has = (type: DelegationType) => activeOf(page.delegates, type).length > 0;
  const points: (AgePoint | false)[] =
    to === "adult"
      ? [
          has("guardian") ? "guardiansEnd" : "noGuardians",
          "decidesAlone",
          has("coach") && "coachesStay",
          page.account === null && "needsLogin",
        ]
      : [
          from === "adult" && "guardiansReturn",
          from === "adult" && has("trusted_helper") && "helpersEnd",
          to === "child" && "guardianDecides",
          to === "teen" && from === "child" && "ownLogin",
          to === "teen" && from === "child" && "ownChoices",
          to === "teen" && has("guardian") && "guardiansStay",
        ];
  return [...points.filter((point) => point !== false), "entriesStay"];
}

type Value = string | boolean | null;

/** One line of the history: an entry about several fields has a line for each. */
export type HistoryRow = { id: string; entry: HistoryEntry } & (
  | { kind: "viewed" }
  | { kind: "field"; field: PersonField; before: Value; after: Value }
  /** Which contact detail changed; its values aren't kept. */
  | { kind: "contact"; field: PersonField }
  | { kind: "role"; isGranted: boolean; role: string }
  | { kind: "account"; before: string | null; after: string; reason: string | null }
  | {
      kind: "delegation";
      event: "started" | "requested" | "ended" | "requestEnded";
      before: string | null;
      after: string;
      endReason: string | null;
    }
  /** Something this page doesn't know: shown as it is. */
  | { kind: "other" }
);

const text = (value: Value | undefined): string | null =>
  typeof value === "string" ? value : null;

export function historyRows(entry: HistoryEntry): HistoryRow[] {
  const { id, action, before, after } = entry;
  const other: HistoryRow = { id, entry, kind: "other" };
  switch (action) {
    case "person_viewed":
      return [{ id, entry, kind: "viewed" }];
    case "person_changed": {
      const changed = Object.keys({ ...before, ...after }) as PersonField[];
      const rows: HistoryRow[] = [
        ...changed.map((field) => ({
          id: `${id}/${field}`,
          entry,
          kind: "field" as const,
          field,
          before: before?.[field] ?? null,
          after: after?.[field] ?? null,
        })),
        ...entry.fieldsWithoutValues.map((field) => ({
          id: `${id}/${field}`,
          entry,
          kind: "contact" as const,
          field,
        })),
      ];
      return rows.length > 0 ? rows : [other];
    }
    case "federation_role_granted":
    case "federation_role_removed": {
      const isGranted = action === "federation_role_granted";
      const role = text((isGranted ? after : before)?.["role"]);
      return [role === null ? other : { id, entry, kind: "role", isGranted, role }];
    }
    case "account_deactivated":
    case "account_blacklisted":
    case "account_reactivated": {
      const status = text(after?.["status"]);
      if (status === null) return [other];
      const reason = text(after?.["blacklistReason"]);
      return [
        { id, entry, kind: "account", before: text(before?.["status"]), after: status, reason },
      ];
    }
  }
  const status = text(after?.["status"]);
  if (!entry.delegation || status === null) return [other];
  const earlier = text(before?.["status"]);
  const event =
    status === "active"
      ? "started"
      : status === "requested"
        ? "requested"
        : earlier === "requested"
          ? "requestEnded"
          : "ended";
  const endReason = text(after?.["endReason"]);
  return [{ id, entry, kind: "delegation", event, before: earlier, after: status, endReason }];
}
