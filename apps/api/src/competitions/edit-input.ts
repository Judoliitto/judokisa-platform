import { problem, problemCode } from "../problem.ts";

export function invalid(field: string): never {
  throw problem(422, "validation_failed", {
    errors: [{ pointer: "/" + field, code: problemCode("invalid_value") }],
  });
}

export function object(value: unknown, fields: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length)
    throw problem(422, "validation_failed");
  if (Object.keys(value).some((key) => !fields.includes(key))) throw problem(422, "unknown_field");
  return value as Record<string, unknown>;
}

export type Parser<T> = (value: unknown, field: string) => T;
export function nullable<T>(parse: Parser<T>): Parser<T | null> {
  return (value, field) => (value === null ? null : parse(value, field));
}

export function text(max = Infinity): Parser<string> {
  return (value, field) => {
    if (
      typeof value !== "string" ||
      !value.isWellFormed() ||
      value.includes("\0") ||
      Array.from(value).length > max
    )
      invalid(field);
    return value;
  };
}

export function integer(min = 1, max = 2147483647): Parser<number> {
  return (value, field) =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
      ? value
      : invalid(field);
}

export function choice(values: readonly string[]): Parser<string> {
  return (value, field) =>
    typeof value === "string" && values.includes(value) ? value : invalid(field);
}

export const bilingual: Parser<{ fi: string; en: string | null }> = (value, field) => {
  const { fi, en } = object(value, ["fi", "en"]);
  const finnish = text()(fi, field + "/fi");
  if (!finnish.trim()) invalid(field + "/fi");
  return { fi: finnish, en: nullable(text())(en, field + "/en") || null };
};
