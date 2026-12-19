// Seed loader (developer-experience.md BR-DEV-007, hard rule 3). Local and preview stacks hold
// only data copied from specs/sample-data.md (people, competitions) and the real clubs it uses
// from specs/appendix-clubs.md.
//
// Seed files live in packages/db/seed, named like 0001-persons.json, and load in name order:
//   { "source": "specs/sample-data.md §1", "table": "persons", "rows": [{ "id": "…", … }] }
// Rows are inserted in batches with ON CONFLICT DO NOTHING, each batch in its own write
// transaction through the retry wrapper, so seeding again changes nothing. Give rows fixed IDs.
//
// Before loading, every value under a key containing "name" must appear word for word in the
// source specs, and every email address must be @example.com. That stops made-up or real
// people's data from slipping into a seed (operations.md §6 "Test data check").
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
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
/** Rows per INSERT: far under DSQL's 10,000 changed rows per transaction, with indexes. */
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

/**
 * Checks seed data against the source specs' text. Returns where it found a name that is not
 * in the specs or an email address outside example.com; never the value itself.
 */
export function checkSeedData(files: SeedFile[], sourceText: string): SeedProblem[] {
  const problems: SeedProblem[] = [];
  for (const { file, rows } of files) {
    for (const [index, row] of rows.entries()) {
      for (const [column, value] of Object.entries(row)) {
        if (typeof value !== "string") continue;
        const badName = column.includes("name") && !sourceText.includes(value);
        const badEmail = value.includes("@") && !/^[a-z0-9.]+@example\.com$/.test(value);
        if (badName || badEmail) problems.push({ file, row: index + 1, column });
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

export async function seed(
  runner: TransactionRunner,
  folder: string,
  sourceText: string,
): Promise<SeedResult> {
  const files = await readSeedFiles(folder);
  const problems = checkSeedData(files, sourceText);
  if (problems.length > 0) {
    const list = problems.map((p) => `  ${p.file} row ${String(p.row)} column ${p.column}`);
    throw new SeedError(
      `Seed data must be copied from ${seedSources.join(" or ")} (hard rule 3):\n${list.join("\n")}`,
    );
  }
  let rows = 0;
  for (const { table, rows: tableRows } of files) {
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
