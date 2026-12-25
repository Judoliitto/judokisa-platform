// The request bodies of createEntries, updateEntry and moveEntries. In createEntries a malformed body or an unknown field fails the whole
// request; a problem in one item is that item's own failure (features/registration.md §4).
import { isUuidV7 } from "@judokisa/db";
import { MAX_EXTRA_FIELDS, type ExtraField } from "../competitions/category-input.ts";
import { invalid, object } from "../competitions/edit-input.ts";
import { problem, type FieldIssue } from "../problem.ts";
import type { EligibilityWarning } from "./eligibility.ts";
import { invalidExtraValues, missingExtraFields, type ExtraValue } from "./extra-values.ts";

const MAX_ENTRIES = 100;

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
    | "required"
    | "invalid_value"
    | "invalid_email"
    | "duplicate"
    | "not_in_competition"
    | "not_in_category"
    | "not_individual";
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

/** As the API gives it (competitions/version.ts). */
const entryVersion: Parser<string> = (value) =>
  typeof value === "string" && /^"\d{1,16}"$/.test(value) ? value : undefined;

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

  const { errors, field, extraValues } = fieldReader(object(item, FIELDS), path);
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

/** Reads the fields of one entry. A value that is not valid is undefined and adds an error. */
function fieldReader(values: Record<string, unknown>, path: string) {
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
    if (!Array.isArray(list) || list.length > MAX_EXTRA_FIELDS) return undefined;
    return list.flatMap((row: unknown, position) => {
      const { key, value } = object(row, ["key", "value"]);
      const parsed = extraValue(value);
      if (typeof key === "string" && parsed !== undefined) return [{ key, value: parsed }];
      errors.push({ pointer: `${path}extraValues/${String(position)}`, code: "invalid_value" });
      return [];
    });
  };
  return { errors, field, extraValues };
}

/** What changes; a field that was not sent is undefined. */
export interface EntryPatch {
  readonly categoryId: string | undefined;
  readonly weightClass: string | undefined;
  readonly contactEmail: string | undefined;
  readonly contactPhone: string | null | undefined;
  readonly extraValues: readonly ExtraValue[] | undefined;
  readonly acceptWarnings: boolean;
}

const PATCH_FIELDS = FIELDS.filter((name) => name !== "personId" && name !== "clubId");

export function parseEntryPatch(body: unknown): EntryPatch {
  const values = object(body, PATCH_FIELDS);
  const { errors, field, extraValues } = fieldReader(values, "/");
  const sent = <T>(name: string, parse: Parser<T>) =>
    values[name] === undefined ? undefined : field(name, parse);
  const phone = sent("contactPhone", orNull(text(40)));
  const patch = {
    categoryId: sent("categoryId", uuid),
    weightClass: sent("weightClass", text(20)),
    contactEmail: sent("contactEmail", email),
    contactPhone: phone === undefined ? undefined : phone?.trim() || null,
    extraValues: sent("extraValues", extraValues),
    acceptWarnings: field("acceptWarnings", boolean, false) ?? false,
  };
  refuseInvalid(errors);
  return patch;
}

function refuseInvalid(errors: readonly ItemIssue[]): void {
  // The codes are our own, and problemBody checks them again.
  if (errors.length)
    throw problem(422, "validation_failed", {
      errors: errors as readonly unknown[] as readonly FieldIssue[],
    });
}

export interface EntryMove {
  /** In request order, each entry once. */
  readonly entries: readonly { readonly id: string; readonly version: string }[];
  readonly categoryId: string;
  readonly weightClass: string;
  readonly acceptWarnings: boolean;
  readonly overCapacity: boolean;
}

const MOVE_FIELDS = ["entries", "categoryId", "weightClass", "acceptWarnings", "overCapacity"];

export function parseEntryMove(body: unknown): EntryMove {
  const values = object(body, MOVE_FIELDS);
  const { errors, field } = fieldReader(values, "/");
  const list = values["entries"];
  if (!Array.isArray(list) || !list.length || list.length > MAX_ENTRIES) invalid("entries");
  const seen = new Set<string>();
  const entries = list.map((item: unknown, index) => {
    const path = `/entries/${String(index)}`;
    if (!item || typeof item !== "object" || Array.isArray(item)) invalid(path.slice(1));
    const each = fieldReader(object(item, ["id", "version"]), path + "/");
    const entry = { id: each.field("id", uuid), version: each.field("version", entryVersion) };
    errors.push(...each.errors);
    if (entry.id !== undefined && seen.has(entry.id))
      errors.push({ pointer: path + "/id", code: "duplicate" });
    if (entry.id !== undefined) seen.add(entry.id);
    return entry;
  });
  const move = {
    entries,
    categoryId: field("categoryId", uuid),
    weightClass: field("weightClass", text(20)),
    acceptWarnings: field("acceptWarnings", boolean, false),
    overCapacity: field("overCapacity", boolean, false),
  };
  refuseInvalid(errors);
  // Every field that is not valid has added an error.
  return move as EntryMove;
}

/** The extra values that don't fit the competition's fields, and the missing ones if required. */
export function extraValueIssues(
  fields: readonly ExtraField[],
  values: readonly ExtraValue[],
  path: string,
  requireAll: boolean,
): ItemIssue[] {
  const invalid = invalidExtraValues(fields, values).map((position): ItemIssue => {
    // The key is named only when it is one of the organizer's, not whatever was sent.
    const sent = values[position]?.key;
    const field = fields.find((each) => each.key === sent)?.key;
    return {
      pointer: `${path}extraValues/${String(position)}`,
      code: "invalid_value",
      ...(field === undefined ? {} : { params: { field } }),
    };
  });
  const missing = requireAll ? missingExtraFields(fields, values) : [];
  return [
    ...invalid,
    ...missing.map((field): ItemIssue => ({
      pointer: path + "extraValues",
      code: "required",
      params: { field },
    })),
  ];
}

export function parseDryRun(query: URLSearchParams): boolean {
  const [value = "false", ...others] = query.getAll("dryRun");
  if (others.length || (value !== "true" && value !== "false"))
    throw problem(400, "malformed_request");
  return value === "true";
}
