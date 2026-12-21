// The repository's own migrations and seed (packages/db/migrations, packages/db/seed) apply
// to real PostgreSQL, twice without change: what `pnpm bootstrap` runs (AC-DEV-001).
import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { testClock } from "../../src/clock.ts";
import { migrate } from "../../src/migrate.ts";
import { readSeedSources, seed } from "../../src/seed.ts";
import { createTransactionRunner } from "../../src/transaction.ts";
import { throwAwayDatabase } from "./helpers.ts";

const db = throwAwayDatabase();
const packageRoot = join(import.meta.dirname, "..", "..");
const repositoryRoot = join(packageRoot, "..", "..");
const clock = testClock(new Date("2026-11-22T10:00:00Z"));

describe("the repository's migrations and seed", () => {
  it("apply, and applying them again changes nothing", async () => {
    const runner = createTransactionRunner(db.pool());
    const sources = await readSeedSources(repositoryRoot);
    for (let round = 0; round < 2; round += 1) {
      await migrate(runner, clock, join(packageRoot, "migrations"));
      await seed(runner, join(packageRoot, "seed"), sources);
    }
    const { rows } = await db
      .pool()
      .query<{ name: string; status: string }>(
        "SELECT name, status FROM competitions ORDER BY starts_on, name",
      );
    // sample-data.md §2: eight competitions, one of each state the calendar must handle.
    assert.deepEqual(rows, [
      { name: "Savon Judo 2026", status: "completed" },
      { name: "Lahden Marraskuun Judo 2026", status: "published" },
      { name: "Tampereen Talvijudo 2026", status: "published" },
      { name: "Rovaniemen Joulujudo 2026", status: "cancelled" },
      { name: "Pohjoisen Judokisat 2027", status: "published" },
      { name: "Espoon Kevätjudo 2027", status: "draft" },
      { name: "Judon SM-kilpailut 2027", status: "published" },
      { name: "Vantaan Kesäjudo 2027", status: "published" },
    ]);
  });
});
