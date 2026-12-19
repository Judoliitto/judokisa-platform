import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { checkSeedData, parseSeedFile, readSeedFiles, readSeedSources } from "./seed.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..", "..");

const file = (rows: unknown[]) =>
  JSON.stringify({ source: "specs/sample-data.md §1", table: "persons", rows });

describe("seed data", () => {
  it("in packages/db/seed is copied from the sample data (hard rule 3)", async () => {
    const files = await readSeedFiles(join(import.meta.dirname, "..", "seed"));
    const sources = await readSeedSources(repositoryRoot);
    assert.deepEqual(checkSeedData(files, sources), []);
  });

  it("accepts names from sample-data.md and example.com addresses", async () => {
    const sources = await readSeedSources(repositoryRoot);
    const seed = parseSeedFile(
      "0001-persons.json",
      file([
        {
          id: "0193a5c0-0000-7000-8000-000000000001",
          first_name: "Sanna",
          last_name: "Lehtinen",
          email: "sanna.lehtinen@example.com",
          club_name: "Vantaan Jukara",
        },
      ]),
    );
    assert.deepEqual(checkSeedData([seed], sources), []);
  });

  it("finds names not in the specs and other email domains, without echoing them", async () => {
    const sources = await readSeedSources(repositoryRoot);
    const seed = parseSeedFile(
      "0001-persons.json",
      file([
        { first_name: "Sanna", last_name: "Lehtinen", email: "sanna.lehtinen@example.com" },
        { first_name: "Zyxwvut", last_name: "Lehtinen", email: "someone@gmail.test" },
      ]),
    );
    assert.deepEqual(checkSeedData([seed], sources), [
      { file: "0001-persons.json", row: 2, column: "first_name" },
      { file: "0001-persons.json", row: 2, column: "email" },
    ]);
  });

  it("refuses a file without a spec source, a bad table name or mixed columns", () => {
    assert.throws(
      () => parseSeedFile("0001-a.json", JSON.stringify({ source: "x", table: "a", rows: [] })),
      /source/,
    );
    assert.throws(
      () =>
        parseSeedFile(
          "0001-a.json",
          JSON.stringify({ source: "specs/sample-data.md", table: "a; DROP", rows: [] }),
        ),
      /table/,
    );
    assert.throws(() => parseSeedFile("0001-a.json", file([{ a: 1 }, { b: 1 }])), /columns/);
    assert.throws(() => parseSeedFile("0001-a.json", file([{ 'a"': 1 }])), /column/);
    assert.throws(() => parseSeedFile("0001-a.json", file([{ a: { b: 1 } }])), /scalar/);
  });
});
