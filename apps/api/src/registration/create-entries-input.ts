// The request body of createEntries. A malformed body or an unknown field fails the whole
// request; a problem in one item is that item's own failure (features/registration.md §4).
import { isUuidV7 } from "@judokisa/db";
import { invalid, object } from "../competitions/edit-input.ts";
import type { EligibilityWarning } from "./eligibility.ts";
import type { ExtraValue } from "./extra-values.ts";

const MAX_ENTRIES = 100;
const MAX_EXTRA_VALUES = 1000;

/** The contact details and extra values are personal data: never logged. */
export interface NewEntry {
  readonly personId: string;
  readonly categoryId: string;
  readonly weightClass: string;
  readonly clubId: string | null;
  readonly contactEmail: string;
  readonly contactPhone: string | null;
  readonly extraValues: readonly ExtraValue[];
  readonly acceptWarnings: boolean;
}

/** Codes only: failures are saved with the idempotency key. */
export interface ItemIssue {
  readonly pointer: string;
  readonly code:
    "required" | "invalid_value" | "invalid_email" | "not_in_competition" | "not_in_category";
  /** `field`: the key of the extra field, as the organizer defined it. */
  readonly params?: { readonly field: string };
}

export interface ItemFailure {
  readonly code:
    | "not_found"
    | "already_entered"
    | "person_required"
    | "club_not_a_membership"
    | "eligibility_warning"
    | "validation_failed";
  readonly errors?: readonly ItemIssue[];
  readonly warnings?: readonly EligibilityWarning[];
}

export type NewEntryItem = { readonly entry: NewEntry } | { readonly failure: ItemFailure };

/** Returns undefined for a value that is not valid. */
type Parser<T> = (value: unknown) => T | undefined;

const uuid: Parser<string> = (value) => {
  const id = typeof value === "string" ? value.toLowerCase() : "";
  return isUuidV7(id) ? id : undefined;
};
const text =
  (max: number): Parser<string> =>
  (value) =>
    typeof value === "string" &&
    value.isWellFormed() &&
    !value.includes("\0") &&
    Array.from(value).length <= max
      ? value
      : undefined;
const boolean: Parser<boolean> = (value) => (typeof value === "boolean" ? value : undefined);
const orNull =
  <T>(parse: Parser<T>): Parser<T | null> =>
  (value) =>
    value === null ? null : parse(value);

const email: Parser<string> = (value) => {
  const address = text(254)(value)?.trim();
  return address && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ? address : undefined;
};
const extraValue: Parser<ExtraValue["value"]> = (value) =>
  typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))
    ? value
    : text(1000)(value);

const FIELDS = [
  "personId",
  "categoryId",
  "weightClass",
  "clubId",
  "contactEmail",
  "contactPhone",
  "extraValues",
  "acceptWarnings",
];

/** The items in request order. Throws the problem of the whole request. */
export function parseNewEntries(body: unknown): NewEntryItem[] {
  const { entries } = object(body, ["entries"]);
  if (!Array.isArray(entries) || !entries.length || entries.length > MAX_ENTRIES)
    invalid("entries");
  return entries.map(parseItem);
}

function parseItem(item: unknown, index: number): NewEntryItem {
  const path = `/entries/${String(index)}/`;
  if (!item || typeof item !== "object" || Array.isArray(item)) invalid(path.slice(1, -1));
  // Whatever describes the person instead of the ID (BR-REG-004).
  if (((item as { personId?: unknown }).personId ?? null) === null)
    return { failure: { code: "person_required" } };

  const values = object(item, FIELDS);
  const errors: ItemIssue[] = [];
  const field = <T>(name: string, parse: Parser<T>, fallback?: T): T | undefined => {
    const value = values[name];
    if (value === undefined && fallback !== undefined) return fallback;
    const parsed = parse(value);
    if (parsed === undefined) {
      const missing = value === undefined || (typeof value === "string" && !value.trim());
      const code = missing ? "required" : name === "contactEmail" ? "invalid_email" : null;
      errors.push({ pointer: path + name, code: code ?? "invalid_value" });
    }
    return parsed;
  };
  const extraValues: Parser<ExtraValue[]> = (list) => {
    if (!Array.isArray(list) || list.length > MAX_EXTRA_VALUES) return undefined;
    return list.flatMap((row: unknown, position) => {
      const { key, value } = object(row, ["key", "value"]);
      const parsed = extraValue(value);
      if (typeof key === "string" && parsed !== undefined) return [{ key, value: parsed }];
      errors.push({ pointer: `${path}extraValues/${String(position)}`, code: "invalid_value" });
      return [];
    });
  };

  const entry = {
    personId: field("personId", uuid),
    categoryId: field("categoryId", uuid),
    weightClass: field("weightClass", text(20)),
    clubId: field("clubId", orNull(uuid)),
    contactEmail: field("contactEmail", email),
    contactPhone: field("contactPhone", orNull(text(40)), null),
    extraValues: field("extraValues", extraValues, []),
    acceptWarnings: field("acceptWarnings", boolean, false),
  };
  if (errors.length) return { failure: { code: "validation_failed", errors } };
  // Every field that is not valid has added an error.
  const valid = entry as NewEntry;
  return { entry: { ...valid, contactPhone: valid.contactPhone?.trim() || null } };
}
