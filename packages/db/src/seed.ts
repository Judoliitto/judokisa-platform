// Seed loader (developer-experience.md BR-DEV-007, hard rule 3). Local and preview stacks hold
// only data copied from specs/sample-data.md (people, competitions) and the real clubs it uses
// from specs/appendix-clubs.md.
//
// Seed files live in packages/db/seed, named like 0001-persons.json, and load in name order:
//   { "source": "specs/sample-data.md §1", "table": "persons", "rows": [{ "id": "…", … }] }
// Rows are inserted in batches with ON CONFLICT DO NOTHING, each batch in its own write
// transaction through the retry wrapper, so seeding again changes nothing. Give rows fixed IDs.
//
// Competitors that the files count but don't list are generated (seed-entries.ts).
//
// Before loading, personal data is checked against the source specs (see checkSeedData). That
// stops made-up or real people's data from slipping into a seed (operations.md §6 "Test data
// check").
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { generateEntries } from "./seed-entries.ts";
import type { TransactionRunner } from "./transaction.ts";

export type SeedValue = string | number | boolean | null;
export type SeedRow = Record<string, SeedValue>;

export interface SeedFile {
  file: string;
  source: string;
  table: string;
  rows: SeedRow[];
}

export class SeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedError";
  }
}

/** The specs seed data may be copied from. */
export const seedSources = ["specs/sample-data.md", "specs/appendix-clubs.md"] as const;

const seedFilePattern = /^\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*\.json$/;
const identifierPattern = /^[a-z_][a-z0-9_]*$/;
/** Rows per INSERT: far under DSQL's 3,000 changed rows per transaction (ADR-0003). */
export const seedBatchSize = 500;

export async function readSeedFiles(folder: string): Promise<SeedFile[]> {
  const names = (await readdir(folder)).filter((name) => name.endsWith(".json")).sort();
  const files: SeedFile[] = [];
  for (const name of names) {
    if (!seedFilePattern.test(name)) {
      throw new SeedError(`Name seed files like "0001-persons.json": ${name}`);
    }
    files.push(parseSeedFile(name, await readFile(join(folder, name), "utf8")));
  }
  return files;
}

export function parseSeedFile(file: string, text: string): SeedFile {
  const data = JSON.parse(text) as unknown;
  if (typeof data !== "object" || data === null) throw new SeedError(`${file}: not an object`);
  const { source, table, rows } = data as Record<string, unknown>;
  if (typeof source !== "string" || !seedSources.some((spec) => source.startsWith(spec))) {
    throw new SeedError(`${file}: "source" must name one of ${seedSources.join(", ")}`);
  }
  if (typeof table !== "string" || !identifierPattern.test(table)) {
    throw new SeedError(`${file}: "table" must be a lower-case table name`);
  }
  if (!Array.isArray(rows)) throw new SeedError(`${file}: "rows" must be a list`);
  const list: unknown[] = rows;
  let columns: string | undefined;
  for (const [index, row] of list.entries()) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      throw new SeedError(`${file}: row ${String(index + 1)} is not an object`);
    }
    const keys = Object.keys(row).sort().join();
    columns ??= keys;
    if (keys === "" || keys !== columns) {
      throw new SeedError(`${file}: row ${String(index + 1)} has different columns`);
    }
    for (const [key, value] of Object.entries(row)) {
      if (!identifierPattern.test(key)) {
        throw new SeedError(`${file}: column "${key}" must be a lower-case name`);
      }
      if (value !== null && !["string", "number", "boolean"].includes(typeof value)) {
        throw new SeedError(`${file}: row ${String(index + 1)} column ${key} must be a scalar`);
      }
    }
  }
  return { file, source, table, rows: list as SeedRow[] };
}

export interface SeedProblem {
  file: string;
  row: number;
  column: string;
}

/** Columns whose values must be copied whole from the source specs. */
const copiedColumn = /name|birth|dob|phone|address|street|postal/;
const birthColumn = /birth|dob/;
const exampleEmail = /^[a-z0-9]+(?:[.-][a-z0-9]+)*@example\.com$/;

/** True if `phrase` is in `text` as whole words, not as a part of a longer word or number. */
function containsWhole(text: string, phrase: string): boolean {
  if (phrase.trim() === "") return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(text);
}

/** ISO dates as the specs write them: 2017-03-14 → 14.3.2017. */
function asWritten(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  return `${String(Number(match[3]))}.${String(Number(match[2]))}.${String(match[1])}`;
}

/** The full names a row holds as `…first_name` and `…last_name` pairs, with their columns. */
function fullNames(row: SeedRow): { column: string; name: string }[] {
  return Object.entries(row).flatMap(([column, first]) => {
    if (!column.endsWith("first_name")) return [];
    const last = row[column.replace(/first_name$/, "last_name")];
    if (typeof first !== "string" || typeof last !== "string") return [];
    return [{ column, name: `${first} ${last}` }];
  });
}

/**
 * Checks seed data against the source specs' text and returns where it found:
 * - a name, date of birth, phone number or address that is not in the specs as a whole value;
 * - a first and last name that the specs don't have as one person;
 * - a date of birth that the specs don't give on the same line as the row's person;
 * - an email address outside example.com.
 * It never returns the value itself.
 */
export function checkSeedData(files: SeedFile[], sourceText: string): SeedProblem[] {
  const problems: SeedProblem[] = [];
  const sourceLines = sourceText.split("\n");
  for (const { file, rows } of files) {
    for (const [index, row] of rows.entries()) {
      const names = fullNames(row);
      const unknown = names.filter(({ name }) => !containsWhole(sourceText, name));
      // The lines that a date of birth in this row may come from.
      const personLines = names.length
        ? sourceLines.filter((line) => names.some(({ name }) => containsWhole(line, name)))
        : sourceLines;
      for (const [column, value] of Object.entries(row)) {
        if (value === null) continue;
        const text = String(value);
        let bad = unknown.some((pair) => pair.column === column);
        if (
          column === "email" ||
          column.endsWith("_email") ||
          (typeof value === "string" && (column.includes("email") || text.includes("@")))
        ) {
          bad ||= !exampleEmail.test(text);
        } else if (birthColumn.test(column)) {
          bad ||= !personLines.some((line) => containsWhole(line, asWritten(text)));
        } else if (copiedColumn.test(column)) {
          bad ||= !containsWhole(sourceText, text);
        }
        if (bad) problems.push({ file, row: index + 1, column });
      }
    }
  }
  return problems;
}

export async function readSeedSources(repositoryRoot: string): Promise<string> {
  const texts = await Promise.all(
    seedSources.map((spec) => readFile(join(repositoryRoot, spec), "utf8")),
  );
  return texts.join("\n");
}

function quote(identifier: string): string {
  // Identifiers are checked against identifierPattern; quoting is a second guard.
  return `"${identifier.replaceAll('"', '""')}"`;
}

export interface SeedResult {
  files: number;
  rows: number;
}

/** The Finnish calendar date, as the database has dates. */
const finnishDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki" });

/**
 * The seed files tell of 22.11.2026 (sample-data.md). Where the real date is later, the published
 * competitions that have ended by then become completed, as their last day ended. Otherwise the
 * past list would have competitions that look unfinished (BR-CMP-022).
 */
export function completeEnded(files: readonly SeedFile[], now: Date): SeedFile[] {
  const today = finnishDay.format(now);
  return files.map((file) => {
    if (file.table !== "competitions") return file;
    const rows = file.rows.map((row) => {
      const endsOn = String(row["ends_on"]);
      if (row["status"] !== "published" || endsOn >= today) return row;
      // Midnight in Finland (1.00 in summer), so a reset early the next morning is after it.
      const completedAt = `${endsOn}T22:00:00Z`;
      return { ...row, status: "completed", completed_at: completedAt, updated_at: completedAt };
    });
    return { ...file, rows };
  });
}

/** With `now`, the competitions that have ended by then are completed (`completeEnded`). */
export async function seed(
  runner: TransactionRunner,
  folder: string,
  sourceText: string,
  { now }: { now?: Date } = {},
): Promise<SeedResult> {
  const read = await readSeedFiles(folder);
  const files = now ? completeEnded(read, now) : read;
  const problems = checkSeedData(files, sourceText);
  if (problems.length > 0) {
    const list = problems.map((p) => `  ${p.file} row ${String(p.row)} column ${p.column}`);
    throw new SeedError(
      `Seed data must be copied from ${seedSources.join(" or ")} (hard rule 3):\n${list.join("\n")}`,
    );
  }
  // The competitors the files only count (sample-data.md §2.7).
  const generated = generateEntries(files);
  let rows = 0;
  for (const { table, rows: tableRows } of [...files, ...generated]) {
    const first = tableRows[0];
    if (first === undefined) continue;
    const columns = Object.keys(first);
    for (let start = 0; start < tableRows.length; start += seedBatchSize) {
      const batch = tableRows.slice(start, start + seedBatchSize);
      const values: SeedValue[] = [];
      const tuples = batch.map((row) => {
        const placeholders = columns.map((column) => {
          values.push(row[column] ?? null);
          return `$${String(values.length)}`;
        });
        return `(${placeholders.join(", ")})`;
      });
      const sql =
        `INSERT INTO ${quote(table)} (${columns.map(quote).join(", ")}) ` +
        `VALUES ${tuples.join(", ")} ON CONFLICT DO NOTHING`;
      await runner.write("db.seed", (tx) => tx.query(sql, values));
      rows += batch.length;
    }
  }
  return { files: files.length, rows };
}
