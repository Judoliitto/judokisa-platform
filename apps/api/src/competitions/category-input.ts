import { isUuidV7 } from "@judokisa/db";
import { bilingual, choice, integer, invalid, nullable, object, text } from "./edit-input.ts";

export interface CategoryFields {
  entryType: string;
  code: string;
  name: ReturnType<typeof bilingual>;
  minAge: number | null;
  maxAge: number | null;
  gender: string;
  maxEntries: number | null;
  weightClasses: string[];
}

export type CategoryPatch = Partial<Omit<CategoryFields, "entryType">>;

const patch = {
  code: (value: unknown, path: string) =>
    typeof value === "string" && /^[A-Za-z0-9-]{1,20}$/.test(value) ? value : invalid(path),
  name: bilingual,
  minAge: nullable(integer(0)),
  maxAge: (value: unknown, path: string) => nullable(integer(0))(value, path) || null,
  gender: choice(["men", "women", "both"]),
  maxEntries: nullable(integer()),
  weightClasses: (value: unknown, path: string) =>
    boundedList(value, path).map((label, index) => text(6)(label, path + "/" + String(index))),
};

function boundedList(value: unknown, path: string): unknown[] {
  // A full replacement may delete and insert rows with up to two indexes each.
  if (!Array.isArray(value) || value.length > 1000) invalid(path);
  return value;
}

export function parseCategory(body: unknown): CategoryFields {
  const values = object(body, ["entryType", ...Object.keys(patch)]);
  return {
    entryType: choice(["individual", "kata", "team"])(values.entryType, "entryType"),
    code: patch.code(values.code, "code"),
    name: patch.name(values.name, "name"),
    minAge: patch.minAge(values.minAge ?? null, "minAge"),
    maxAge: patch.maxAge(values.maxAge ?? null, "maxAge"),
    gender: patch.gender(values.gender, "gender"),
    maxEntries: patch.maxEntries(values.maxEntries ?? null, "maxEntries"),
    weightClasses: patch.weightClasses(values.weightClasses, "weightClasses"),
  };
}

export function parseCategoryPatch(body: unknown): CategoryPatch {
  const values = object(body, Object.keys(patch));
  return Object.fromEntries(
    Object.entries(patch)
      .filter(([field]) => Object.hasOwn(values, field))
      .map(([field, parse]) => [field, parse(values[field], field)]),
  );
}

export function parseCategoryOrder(body: unknown) {
  const { categoryIds } = object(body, ["categoryIds"]);
  if (!Array.isArray(categoryIds)) invalid("categoryIds");
  const order = categoryIds.map((id: unknown, index) =>
    typeof id === "string" && isUuidV7(id.toLowerCase())
      ? id.toLowerCase()
      : invalid("categoryIds/" + String(index)),
  );
  if (new Set(order).size !== order.length) invalid("categoryIds");
  return order;
}

export interface ExtraField {
  key: string;
  label: ReturnType<typeof bilingual>;
  type: string;
  options?: ReturnType<typeof bilingual>[];
  required: boolean;
}

export function parseExtraFields(body: unknown): ExtraField[] {
  const { items } = object(body, ["items"]);
  const keys = new Set<string>();
  return boundedList(items, "items").map((item, index) => {
    const row = object(item, ["key", "label", "type", "required", "options"]);
    const path = "items/" + String(index);
    const { key, required } = row;
    if (typeof key !== "string" || !/^[a-z][a-z0-9_]{0,49}$/.test(key) || keys.has(key))
      invalid(path + "/key");
    keys.add(key);
    if (typeof required !== "boolean") invalid(path + "/required");
    const type = choice(["text", "number", "select", "checkbox"])(row.type, path + "/type");
    const label = bilingual(row.label, path + "/label");
    if (type !== "select") {
      if (Object.hasOwn(row, "options")) invalid(path + "/options");
      return { key, label, type, required };
    }
    const optionPath = path + "/options";
    const options = boundedList(row.options, optionPath).map((option, i) =>
      bilingual(option, optionPath + "/" + String(i)),
    );
    if (!options.length || new Set(options.map((option) => option.fi)).size !== options.length)
      invalid(optionPath);
    return { key, label, type, required, options };
  });
}
