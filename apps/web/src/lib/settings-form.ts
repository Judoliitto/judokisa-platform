// The settings forms' values: how typed text becomes the API's fields, and which fields an
// edit sends (BR-CMP-014: only those that change). Pure, so it is tested without rendering.
import { finnishFromInstant, instantFromFinnish, isoFromFinnishDate } from "@judokisa/ui/values";
import { LEVELS } from "./filters.ts";
import type { FieldIssue, ManagedCompetition } from "./manage.ts";

export type FieldError =
  "required" | "invalid_value" | "invalid_date" | "date_order" | "slug_taken" | "number";
export type FieldErrors = Partial<Record<string, FieldError>>;

/** Reads one submitted form into API values, collecting the fields that can't be read. */
export function reader(data: FormData) {
  const errors: FieldErrors = {};
  const raw = (name: string) => {
    const value = data.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  return {
    errors,
    raw,
    /** Every value of a repeated field, in page order. */
    all: (name: string) =>
      data.getAll(name).map((value) => (typeof value === "string" ? value.trim() : "")),
    optional: (name: string) => raw(name) || null,
    required: (name: string) => {
      const value = raw(name);
      if (!value) errors[name] = "required";
      return value;
    },
    /** A whole number from `min` to `max`; empty is null. */
    number: (name: string, min = 1, max = Number.MAX_SAFE_INTEGER) => {
      const value = raw(name);
      if (!value) return null;
      const number = Number(value);
      if (!/^\d+$/.test(value) || number < min || number > max) errors[name] = "number";
      return number;
    },
    date: (name: string) => {
      const value = raw(name);
      const iso = isoFromFinnishDate(value);
      if (!iso) errors[name] = value ? "invalid_date" : "required";
      return iso ?? "";
    },
    /** A Finnish date and time as a UTC instant; both empty is null. */
    instant: (name: string) => {
      const [date, time] = [raw(`${name}-date`), raw(`${name}-time`)];
      if (!date && !time) return null;
      const instant = instantFromFinnish(date, time);
      if (!instant) errors[name] = "invalid_date";
      return instant;
    },
    /** A text in both languages: both empty is null; English alone needs the Finnish. */
    bilingual: (name: string) => {
      const [fi, en] = [raw(`${name}-fi`), raw(`${name}-en`)];
      if (!fi && !en) return null;
      if (!fi) errors[name] = "required";
      return { fi, en: en || null };
    },
  };
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;

function same(a: unknown, b: unknown): boolean {
  // The API writes an instant with milliseconds; the form reads minutes.
  if (typeof a === "string" && typeof b === "string" && INSTANT.test(a) && INSTANT.test(b)) {
    const [first, second] = [finnishFromInstant(a), finnishFromInstant(b)];
    return first.date === second.date && first.time === second.time;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The fields of `values` that differ from the competition's. */
export function changedFields<T extends object>(current: object, values: T): Partial<T> {
  const now = current as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(values).filter(([field, value]) => !same(now[field], value)),
  ) as Partial<T>;
}

/** The levels the caller may give the competition; to or from KV needs its own right (BR-CMP-007). */
export function levelsOffered({
  level,
  editRights,
}: Pick<ManagedCompetition, "level" | "editRights">) {
  return LEVELS.filter(
    (value) => editRights.canChangeKvLevel || (value === "KV") === (level === "KV"),
  );
}

/** The API's field errors (422) by form field: "/refereeNeed/0/minCount" → "refereeNeed.0.minCount". */
export function issueErrors(issues: readonly FieldIssue[]): FieldErrors {
  const known = ["required", "invalid_date", "date_order", "slug_taken"];
  return Object.fromEntries(
    issues.map(({ pointer, code }) => [
      pointer.slice(1).replaceAll("/", "."),
      known.includes(code) ? (code as FieldError) : "invalid_value",
    ]),
  );
}

/** Where on the settings page, or on which tab, each missing publish requirement is filled in. */
export const CHECK_SECTIONS = {
  venue_name: "logistiikka",
  street_address: "logistiikka",
  city: "logistiikka",
  area: "perustiedot",
  registration_opens_at: "paivat",
  registration_closes_at: "paivat",
  changes_allowed_until: "paivat",
  tatami_count: "logistiikka",
  categories: "sarjat",
  dates_in_order: "paivat",
  categories_valid: "sarjat",
} as const;
export type CheckCode = keyof typeof CHECK_SECTIONS;
