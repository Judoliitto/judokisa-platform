// The setup function against the local stack's PostgreSQL, with the files that the deploy packs.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it, mock } from "node:test";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { setUp } from "../../functions/database.ts";
import { databaseFiles } from "../../src/database-functions.ts";

describe("database-setup", () => {
  const role = `judokisa_test_setup_${String(process.pid)}`;
  const folder = mkdtempSync(join(tmpdir(), "judokisa-setup-"));
  // Before throwAwayDatabase, whose own clean-up closes the connections.
  after(async () => {
    mock.restoreAll();
    rmSync(folder, { recursive: true, force: true });
    await db.pool().query(`DROP OWNED BY ${role}`);
    await db.pool().query(`DROP ROLE ${role}`);
  });
  const db = throwAwayDatabase();
  const count = async (table: string) => {
    const { rows } = await db
      .pool()
      .query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
    return rows[0]?.n ?? 0;
  };

  before(() => {
    mock.method(console, "log", () => undefined);
    for (const [path, text] of Object.entries(databaseFiles())) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), text);
    }
    // PostgreSQL has no setting for the schema, so the function makes it but uses "public".
    Object.assign(process.env, db.env(), {
      LAMBDA_TASK_ROOT: folder,
      JUDOKISA_ENV: "staging",
      SAMPLE_DATA: "no",
      API_ROLE: role,
      API_SCHEMA: "public",
    });
  });

  it("makes the tables and the API's rights, and no rows without the setting", async () => {
    assert.deepEqual(await setUp(), { ok: true });
    assert.ok((await count("schema_migrations")) > 0);
    assert.equal(await count("competitions"), 0);
    const { rows } = await db
      .pool()
      .query("SELECT has_table_privilege($1, 'competitions', 'SELECT') AS ok", [role]);
    assert.deepEqual(rows, [{ ok: true }]);
  });

  it("refuses the sample data outside staging", async () => {
    Object.assign(process.env, { SAMPLE_DATA: "yes", JUDOKISA_ENV: "production" });
    await assert.rejects(setUp(), /Sample data is loaded only on staging/);
    assert.equal(await count("competitions"), 0);
  });

  it("loads the sample data on staging, and keeps changed rows on the next run", async () => {
    Object.assign(process.env, { JUDOKISA_ENV: "staging" });
    await setUp();
    const competitions = await count("competitions");
    assert.ok(competitions > 0);
    await db.pool().query("UPDATE competitions SET city = 'Changed'");
    await setUp();
    assert.equal(await count("competitions"), competitions);
    assert.equal(await count("competitions WHERE city = 'Changed'"), competitions);
  });

  it("tells which migration failed, and nothing about the data", async () => {
    const name = "9999-fails.sql";
    writeFileSync(join(folder, "migrations", name), "ALTER TABLE not_there ADD COLUMN x text;\n");
    await assert.rejects(setUp(), { message: `Database setup failed at ${name}: 42P01` });
  });

  it("names a merged migration that was edited", async () => {
    rmSync(join(folder, "migrations/9999-fails.sql"));
    const [name = ""] = Object.keys(databaseFiles());
    writeFileSync(join(folder, name), `-- edited\n${databaseFiles()[name] ?? ""}`);
    await assert.rejects(setUp(), /was changed after it was applied/);
  });
});
