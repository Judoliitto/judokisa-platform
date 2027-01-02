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
    // sample-data.md §2: ten competitions, one of each state the calendar must handle, and §6:
    // the six past ones of Aino Koskinen's record. §2.8: the demo of results.
    assert.deepEqual(rows, [
      { name: "Pohjanmaan Kevätjudo 2024", status: "completed" },
      { name: "Vaasan Syysjudo 2024", status: "completed" },
      { name: "Tampereen Talvijudo 2024", status: "completed" },
      { name: "Pohjanmaan Kevätjudo 2025", status: "completed" },
      { name: "Savon Judo 2025", status: "completed" },
      { name: "Espoon Kevätjudo 2026", status: "completed" },
      { name: "Savon Judo 2026", status: "completed" },
      { name: "Lahden Marraskuun Judo 2026", status: "published" },
      { name: "Tampereen Talvijudo 2026", status: "published" },
      { name: "Rovaniemen Joulujudo 2026", status: "cancelled" },
      { name: "Turun Syysjudo 2026 (testi: tulokset)", status: "completed" },
      { name: "Pohjoisen Judokisat 2027", status: "published" },
      { name: "Espoon Kevätjudo 2027", status: "draft" },
      { name: "Judon SM-kilpailut 2027", status: "published" },
      { name: "Vantaan Kesäjudo 2027", status: "published" },
      { name: "Aurajoen Judo Open 2027 (testi: jonosta käsin)", status: "published" },
      { name: "Porvoon Jokijudo 2027", status: "published" },
    ]);
  });

  it("has a registered entry with its participant for every counted competitor", async () => {
    // Seeded above. sample-data.md §2.3 and §2.7: rows equal the counts.
    const { rows } = await db.pool().query<{ counted: number; listed: number }>(
      `SELECT k.registered_count AS counted,
              (SELECT count(*)::int FROM entries e JOIN entry_participants p ON p.entry_id = e.id
                 JOIN persons s ON s.id = p.person_id
                WHERE e.category_id = k.id AND e.status = 'registered') AS listed
         FROM categories k`,
    );
    assert.deepEqual(
      rows.filter((row) => row.counted !== row.listed),
      [],
    );
    const totals = await db.pool().query<{ name: string }>(
      `SELECT name FROM competitions c
        WHERE registered_count <> (SELECT count(*) FROM entries e
                                    WHERE e.competition_id = c.id AND e.status = 'registered')`,
    );
    assert.deepEqual(totals.rows, []);
  });
});
