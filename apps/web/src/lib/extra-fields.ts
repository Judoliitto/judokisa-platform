// The extra fields of a competition's registration form as the Lisäkentät tab edits them
// (features/competitions.md §3, BR-CMP-018, openapi ExtraFieldDefinition). The tab holds the
// whole list and saves it at once, so these are pure functions that can be tested without
// rendering.
import type { components } from "@judokisa/api-client";

export type ExtraFieldDefinition = components["schemas"]["ExtraFieldDefinition"];
export type ExtraFieldType = ExtraFieldDefinition["type"];

/**
 * A competition has at most this many extra fields (BR-CMP-018). The API refuses a longer list
 * (openapi.yaml `maxItems`), which the generated client does not carry.
 */
export const MAX_EXTRA_FIELDS = 20;

export const FIELD_TYPES = [
  "text",
  "number",
  "select",
  "checkbox",
] as const satisfies readonly ExtraFieldType[];

export interface DraftOption {
  /** Identifies the option in the editor only. */
  uid: string;
  fi: string;
  /** Empty when there is no English text. */
  en: string;
}

export interface DraftField {
  /** Identifies the field in the editor only. A saved field's uid is its key. */
  uid: string;
  /** The API's key. A new field has none (""): it gets one from its Finnish label when kept. */
  key: string;
  /** Entries have values for it, so the API keeps it (BR-CMP-018). */
  hasValues: boolean;
  fi: string;
  en: string;
  type: ExtraFieldType;
  /** Only used for `select`. */
  options: DraftOption[];
  required: boolean;
}

let counter = 0;

/** A uid for something the user adds. Called only after the page is shown, never while rendering. */
export function nextUid(prefix: string): string {
  counter += 1;
  return `${prefix}${String(counter)}`;
}

/** The saved list as the editor starts with it. */
export function draftFields(definitions: readonly ExtraFieldDefinition[]): DraftField[] {
  return definitions.map((definition) => ({
    uid: definition.key,
    key: definition.key,
    hasValues: definition.hasValues ?? false,
    fi: definition.label.fi,
    en: definition.label.en ?? "",
    type: definition.type,
    options: (definition.options ?? []).map((option, index) => ({
      uid: `${definition.key}-${String(index)}`,
      fi: option.fi,
      en: option.en ?? "",
    })),
    required: definition.required,
  }));
}

/** A field the user has just added: text, optional, no options. */
export function newDraftField(): DraftField {
  return {
    uid: nextUid("new-field-"),
    key: "",
    hasValues: false,
    fi: "",
    en: "",
    type: "text",
    options: [],
    required: false,
  };
}

/** The request body: trimmed text, English as null when empty, options only for `select`. */
export function definitionsOf(fields: readonly DraftField[]): ExtraFieldDefinition[] {
  return fields.map((field) => {
    const label = { fi: field.fi.trim(), en: field.en.trim() || null };
    const base = { key: field.key, label, type: field.type, required: field.required };
    if (field.type !== "select") return base;
    return {
      ...base,
      options: field.options.map((option) => ({
        fi: option.fi.trim(),
        en: option.en.trim() || null,
      })),
    };
  });
}

const LETTERS: Record<string, string> = { ä: "a", ö: "o", å: "a" };

const KEY_MAX = 50;

/**
 * The key of a new extra field, made from its Finnish label and unused in the competition, as
 * BR-CMP-018 says, so that it fits openapi `ExtraFieldDefinition.key`.
 */
export function keyFromLabel(label: string, taken: ReadonlySet<string>): string {
  const cleaned = label
    // A decomposed ä (a + combining dots) must count as ä.
    .normalize("NFC")
    .toLowerCase()
    .replace(/[äöå]/g, (letter) => LETTERS[letter] ?? letter)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const base = /^[a-z]/.test(cleaned)
    ? cleaned
    : ["field", cleaned].filter((part) => part !== "").join("_");
  // The base is cut only as far as the suffix needs, without leaving a `_` before it.
  const withSuffix = (suffix: string) =>
    base.slice(0, KEY_MAX - suffix.length).replace(/_$/, "") + suffix;
  let key = withSuffix("");
  for (let n = 2; taken.has(key); n += 1) key = withSuffix(`_${String(n)}`);
  return key;
}

export interface FieldProblem {
  code: "questionRequired" | "optionRequired" | "optionsRequired" | "optionsDuplicate";
  /** For `optionRequired`: the option without a Finnish text. */
  optionUid?: string;
}

/** What is wrong with a field being edited. Empty when it can be kept. */
export function fieldProblems(field: DraftField): FieldProblem[] {
  const problems: FieldProblem[] = [];
  if (field.fi.trim() === "") problems.push({ code: "questionRequired" });
  if (field.type !== "select") return problems;
  if (field.options.length === 0) problems.push({ code: "optionsRequired" });
  for (const option of field.options) {
    if (option.fi.trim() === "") problems.push({ code: "optionRequired", optionUid: option.uid });
  }
  // The Finnish label is the option's value on an entry (Q106), so it is unique within the field.
  const labels = field.options.map((option) => option.fi.trim()).filter((label) => label !== "");
  if (new Set(labels).size !== labels.length) problems.push({ code: "optionsDuplicate" });
  return problems;
}
