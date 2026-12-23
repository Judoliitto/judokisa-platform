// The values of a competition's extra fields on an entry (features/registration.md BR-REG-012).
import type { ExtraField } from "../competitions/category-input.ts";

/** openapi `ExtraValue`. The value may be personal data: never logged. */
export interface ExtraValue {
  readonly key: string;
  readonly value: string | number | boolean;
}

/**
 * The positions in `values` that don't fit the fields: an unknown or repeated key, a wrong type,
 * or a `select` value that is not the Finnish label of an option (Q106).
 */
export function invalidExtraValues(
  fields: readonly ExtraField[],
  values: readonly ExtraValue[],
): number[] {
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const seen = new Set<string>();
  return values.flatMap(({ key, value }, index) => {
    const field = byKey.get(key);
    const valid = field !== undefined && !seen.has(key) && fits(field, value);
    seen.add(key);
    return valid ? [] : [index];
  });
}

function fits(field: ExtraField, value: ExtraValue["value"]): boolean {
  switch (field.type) {
    case "number":
      return typeof value === "number";
    case "checkbox":
      return typeof value === "boolean";
    case "select":
      return field.options?.some(({ fi }) => fi === value) ?? false;
    default:
      return typeof value === "string";
  }
}

/**
 * The keys of the required fields without a value. Blank text is no value; an unticked checkbox
 * is one (Q118). Only the registrant side must fill them.
 */
export function missingExtraFields(
  fields: readonly Pick<ExtraField, "key" | "required">[],
  values: readonly ExtraValue[],
): string[] {
  const filled = new Set(
    values
      .filter(({ value }) => typeof value !== "string" || value.trim() !== "")
      .map(({ key }) => key),
  );
  return fields.filter(({ key, required }) => required && !filled.has(key)).map(({ key }) => key);
}
