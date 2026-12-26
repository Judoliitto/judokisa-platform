// The CSV that JudoShiai's text import reads (features/registration-organizers.md BR-REG-114).
// Written from how the import behaves, as a trial run confirmed it (#649); it contains no
// JudoShiai code.
//
// The import splits on the separator line by line and has no escape for a quote character inside
// a quoted value, so values never hold a quote or a line break. There is no byte order mark: it
// would stick to the first value.
import { encodeEntryId } from "@judokisa/format";

/** One registered individual entry: the only data that reaches the file. */
export interface JudoShiaiRow {
  readonly entryId: string;
  readonly lastName: string;
  readonly firstName: string;
  readonly birthYear: number | null;
  /** `kyu6`…`kyu1`, `dan1`…`dan10`. */
  readonly grade: string | null;
  readonly club: string | null;
  readonly nationality: string | null;
  readonly categoryCode: string;
  readonly weightClass: string | null;
  /** `man`, `woman` or `unspecified`. */
  readonly gender: string | null;
}

const HEADER = [
  "Last name",
  "First name",
  "Year of birth",
  "Grade",
  "Club",
  "Country",
  "Category",
  // The operator maps columns by hand. As a weight, "-66" would be read as 66 kg.
  "Weight class (not weight)",
  "ID",
  "Sex",
];

/**
 * Text that people typed. A spreadsheet must not read it as a formula, also not one that splits
 * the line at semicolons, as Excel does with Finnish settings.
 */
function text(value: string): string {
  return value
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ")
    .replaceAll('"', "'")
    .replaceAll(";", ",")
    .replace(/^[\s=+\-@＝＋－＠]+/u, "")
    .trim();
}

/** `-30` and `+100` start like a formula but are only numbers. */
const isWeight = (label: string) => /^[+-]\d+(\.\d)?$/.test(label);
const weight = (label: string) => (isWeight(label) ? label : text(label));

/**
 * JudoShiai's name for the class: `T18-57`. It doesn't recognise one with a space. An open class
 * is its category's code alone.
 */
const className = (code: string, label: string) =>
  text(code).replaceAll(" ", "") + (isWeight(label) ? label : "");

/** `kyu6` as `6.kyu`, JudoShiai's own name for the grade. */
const gradeName = (grade: string) => grade.replace(/^(kyu|dan)(\d+)$/, "$2.$1");

const SEX: Readonly<Record<string, string>> = { man: "M", woman: "F" };

const field = (value: string) => (value.includes(",") ? `"${value}"` : value);

/** The whole file: UTF-8, comma-separated, a header line, CRLF line ends. */
export function judoShiaiCsv(rows: readonly JudoShiaiRow[]): string {
  const lines = rows.map((row) => [
    text(row.lastName),
    text(row.firstName),
    row.birthYear === null ? "" : String(row.birthYear),
    row.grade === null ? "" : gradeName(row.grade),
    text(row.club ?? ""),
    text(row.nationality ?? "FIN"),
    className(row.categoryCode, row.weightClass ?? ""),
    weight(row.weightClass ?? ""),
    encodeEntryId(row.entryId),
    SEX[row.gender ?? ""] ?? "",
  ]);
  return [HEADER, ...lines].map((line) => `${line.map(field).join(",")}\r\n`).join("");
}
