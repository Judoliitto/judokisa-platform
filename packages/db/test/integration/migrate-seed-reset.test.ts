import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { testClock } from "../../src/clock.ts";
import { migrate, MigrationError } from "../../src/migrate.ts";
import { dropAllTables } from "../../src/reset.ts";
import { readSeedSources, seed, SeedError } from "../../src/seed.ts";
import { createTransactionRunner } from "../../src/transaction.ts";
import { throwAwayDatabase } from "./helpers.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const clock = testClock(new Date("2026-11-22T10:00:00Z"));
let folder = "";
let migrations = "";
let seeds = "";

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "judokisa-db-"));
  migrations = join(folder, "migrations");
  seeds = join(folder, "seed");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(migrations);
  await mkdir(seeds);
});
after(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe("migrations, seed and reset against PostgreSQL", () => {
  it("applies each step once and records it", async () => {
    const runner = createTransactionRunner(db.pool());
    await writeFile(
      join(migrations, "0001-create-persons.sql"),
      "CREATE TABLE persons (id uuid PRIMARY KEY, first_name text NOT NULL, last_name text NOT NULL);\n",
    );
    await writeFile(
      join(migrations, "0002-index-persons.sql"),
      "CREATE INDEX persons_last_name ON persons (last_name)",
    );
    assert.deepEqual((await migrate(runner, clock, migrations)).applied, [
      "0001-create-persons.sql",
      "0002-index-persons.sql",
    ]);
    const again = await migrate(runner, clock, migrations);
    assert.deepEqual(again, { applied: [], alreadyApplied: 2 });
    const { rows } = await db
      .pool()
      .query("SELECT id, applied_at FROM schema_migrations ORDER BY id");
    assert.equal(rows.length, 2);
  });

  it("stops when an applied migration was edited", async () => {
    const runner = createTransactionRunner(db.pool());
    await writeFile(
      join(migrations, "0002-index-persons.sql"),
      "CREATE INDEX persons_first_name ON persons (first_name)",
    );
    await assert.rejects(migrate(runner, clock, migrations), /changed after it was applied/);
    await writeFile(
      join(migrations, "0002-index-persons.sql"),
      "CREATE INDEX persons_last_name ON persons (last_name)",
    );
  });

  it("refuses a folder that breaks the SQL subset, before running anything", async () => {
    const runner = createTransactionRunner(db.pool());
    await writeFile(join(migrations, "0003-sequence.sql"), "CREATE SEQUENCE s");
    await assert.rejects(migrate(runner, clock, migrations), MigrationError);
    const { rows } = await db.pool().query("SELECT 1 FROM pg_class WHERE relname = 's'");
    assert.equal(rows.length, 0);
    await rm(join(migrations, "0003-sequence.sql"));
  });

  it("seeds sample data idempotently and refuses names not in the specs", async () => {
    const runner = createTransactionRunner(db.pool());
    const sources = await readSeedSources(repositoryRoot);
    const rows = [
      { id: "0193a5c0-0000-7000-8000-000000000001", first_name: "Sanna", last_name: "Lehtinen" },
      { id: "0193a5c0-0000-7000-8000-000000000002", first_name: "Eetu", last_name: "Lehtinen" },
    ];
    await writeFile(
      join(seeds, "0001-persons.json"),
      JSON.stringify({ source: "specs/sample-data.md §1", table: "persons", rows }),
    );
    assert.deepEqual(await seed(runner, seeds, sources), { files: 1, rows: 2 });
    await seed(runner, seeds, sources);
    const count = await db.pool().query<{ n: number }>("SELECT count(*)::int AS n FROM persons");
    assert.equal(count.rows[0]?.n, 2);

    await writeFile(
      join(seeds, "0002-more.json"),
      JSON.stringify({
        source: "specs/sample-data.md §1",
        table: "persons",
        rows: [
          { id: "0193a5c0-0000-7000-8000-000000000003", first_name: "Zyxwvut", last_name: "Q" },
        ],
      }),
    );
    await assert.rejects(seed(runner, seeds, sources), SeedError);
    await rm(join(seeds, "0002-more.json"));
  });

  it("db:reset drops every table, locally only", async () => {
    const runner = createTransactionRunner(db.pool());
    await assert.rejects(dropAllTables(runner, { JUDOKISA_ENV: "preview" }), /only runs locally/);
    await assert.rejects(dropAllTables(runner, {}), /only runs locally/);
    assert.equal(await dropAllTables(runner, { JUDOKISA_ENV: "local" }), 2);
    assert.deepEqual((await migrate(runner, clock, migrations)).applied.length, 2);
  });
});
