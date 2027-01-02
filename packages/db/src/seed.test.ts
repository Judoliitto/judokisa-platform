import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  checkSeedData,
  completeEnded,
  parseSeedFile,
  readSeedFiles,
  readSeedSources,
} from "./seed.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..", "..");

const file = (rows: unknown[]) =>
  JSON.stringify({ source: "specs/sample-data.md §1", table: "persons", rows });

describe("seed data", () => {
  it("in packages/db/seed is copied from the sample data (hard rule 3)", async () => {
    const files = await readSeedFiles(join(import.meta.dirname, "..", "seed"));
    const sources = await readSeedSources(repositoryRoot);
    assert.deepEqual(checkSeedData(files, sources), []);
  });

  it("describes every sign-in persona shortcut in Finnish and English", async () => {
    const files = await readSeedFiles(join(import.meta.dirname, "..", "seed"));
    const accounts = files.filter(({ table }) => table === "accounts").flatMap(({ rows }) => rows);
    const shortcuts = accounts.filter((row) => row["persona_shortcut"] === true);
    assert.ok(shortcuts.length > 0);
    for (const row of shortcuts) {
      assert.ok(row["persona_description_fi"], `no Finnish description: ${String(row["id"])}`);
      assert.ok(row["persona_description_en"], `no English description: ${String(row["id"])}`);
    }
  });

  it("BR-CMP-022: completes the published competitions that have ended, for a later date", async () => {
    const files = await readSeedFiles(join(import.meta.dirname, "..", "seed"));
    const changed = (now: string) => {
      const before = files.flatMap(({ rows }) => rows);
      return completeEnded(files, new Date(now))
        .flatMap(({ rows }) => rows)
        .filter((row, index) => row !== before[index])
        .map((row) => [row["slug"], row["status"], row["completed_at"]]);
    };
    // The sample "today", and Lahti's own day up to midnight in Finland.
    assert.deepEqual(changed("2026-11-22T10:00:00+02:00"), []);
    assert.deepEqual(changed("2026-11-22T23:59:00+02:00"), []);
    const lahti = ["lahden-marraskuun-judo-2026", "completed", "2026-11-22T22:00:00Z"];
    assert.deepEqual(changed("2026-11-23T00:00:00+02:00"), [lahti]);
    // The cancelled Rovaniemi stays as it is.
    assert.deepEqual(changed("2027-01-02T12:00:00+02:00"), [
      lahti,
      ["tampereen-talvijudo-2026", "completed", "2026-12-12T22:00:00Z"],
    ]);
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

  it("matches whole values, full names and dates of birth (BR-DEV-007)", async () => {
    const sources = await readSeedSources(repositoryRoot);
    const columns = (row: Record<string, unknown>) =>
      checkSeedData([parseSeedFile("0001-persons.json", file([row]))], sources).map(
        (problem) => problem.column,
      );
    const eetu = {
      first_name: "Eetu",
      last_name: "Lehtinen",
      date_of_birth: "2017-03-14",
      phone: null,
    };
    assert.deepEqual(columns(eetu), []);
    assert.deepEqual(columns({ ...eetu, phone: "040 000 0001" }), []);
    // A fragment or an empty string is not a value from the specs.
    assert.deepEqual(columns({ club_name: "Vantaan Juka" }), ["club_name"]);
    assert.deepEqual(columns({ first_name: "" }), ["first_name"]);
    // Both names exist, but not as one person.
    assert.deepEqual(columns({ first_name: "Sanna", last_name: "Koskinen" }), ["first_name"]);
    // A date that the specs give to somebody else.
    assert.deepEqual(columns({ ...eetu, date_of_birth: "2012-08-02" }), ["date_of_birth"]);
    assert.deepEqual(columns({ ...eetu, phone: "040 000 0002" }), ["phone"]);
    assert.deepEqual(columns({ home_address: "Testikatu 1" }), ["home_address"]);
    assert.deepEqual(columns({ email: "sanna" }), ["email"]);
  });

  it("allows boolean email metadata while validating address fields (BR-DEV-007)", async () => {
    const sources = await readSeedSources(repositoryRoot);
    const check = (row: Record<string, unknown>) =>
      checkSeedData([parseSeedFile("0001-persons.json", file([row]))], sources).map(
        (problem) => problem.column,
      );
    assert.deepEqual(check({ email_verified: true, email_opt_in: false }), []);
    assert.deepEqual(check({ email: "sanna.lehtinen@example.com" }), []);
    assert.deepEqual(check({ guardian_email: "sanna.lehtinen@example.com" }), []);
    assert.deepEqual(check({ email: true, guardian_email: false }), ["email", "guardian_email"]);
    assert.deepEqual(check({ email_address: "sanna" }), ["email_address"]);
    assert.deepEqual(check({ other: "sanna@invalid.test" }), ["other"]);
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
