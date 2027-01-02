// The setup function against the local stack's PostgreSQL, with the files that the deploy packs.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it, mock } from "node:test";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { reset, setUp } from "../../functions/database.ts";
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

  /** Published competitions whose last day has passed in Finland. */
  const unfinished =
    "competitions WHERE status = 'published' AND ends_on < (now() AT TIME ZONE 'Europe/Helsinki')::date";

  before(() => {
    mock.method(console, "log", () => undefined);
    mock.method(console, "error", () => undefined);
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
    assert.equal(await count("result_classes"), 18);
    assert.equal(await count("competition_results"), 1);
    assert.equal(await count(unfinished), 0);
    const shown = async () => {
      const { rows } = await db
        .pool()
        .query<{ id: string }>("SELECT current_result_set_id AS id FROM competition_results");
      return rows;
    };
    const set = await shown();
    await db.pool().query("UPDATE competitions SET city = 'Changed'");
    await setUp();
    assert.equal(await count("competitions"), competitions);
    assert.equal(await count("competitions WHERE city = 'Changed'"), competitions);
    assert.deepEqual(await shown(), set);
    assert.equal(await count("result_classes"), 18);
  });

  it("resets staging: the testers' rows go, and their keys and the migrations stay", async () => {
    const tables = [
      "competitions",
      "persons",
      "entries",
      "clubs",
      "result_classes",
      "schema_migrations",
    ];
    const before = await Promise.all(tables.map(count));
    const id = "0193a5c0-0000-7000-8000-0000000fff01";
    await db.pool().query(
      `INSERT INTO app_clients (id, name, kind, status, created_at, updated_at)
       VALUES ($1, 'tester', 'pilot', 'active', now(), now())`,
      [id],
    );
    await db.pool().query(
      `INSERT INTO app_credentials (id, app_client_id, label, secret_hash, expires_at, created_at, updated_at)
       VALUES ($1, $1, 'tester-1', repeat('a', 64), now(), now(), now())`,
      [id],
    );
    // A row that isn't in the sample data, and one that a tester changed.
    await db
      .pool()
      .query("UPDATE clubs SET id = $1 WHERE id = (SELECT min(id::text)::uuid FROM clubs)", [id]);
    await db.pool().query("UPDATE competitions SET city = 'Changed'");

    const answer = await reset();
    assert.ok(answer.ok);
    assert.ok(answer.deleted > 0 && answer.loaded > 0);
    assert.equal(answer.resultClasses, 18);
    assert.deepEqual(await Promise.all(tables.map(count)), before);
    assert.equal(await count(`clubs WHERE id = '${id}'`), 0);
    assert.equal(await count("competitions WHERE city = 'Changed'"), 0);
    assert.equal(await count(unfinished), 0);
    assert.equal(await count("app_clients"), 1);
    assert.equal(await count("app_credentials"), 1);
    // The next deploy finds the same migrations.
    assert.deepEqual(await setUp(), { ok: true });
  });

  it("resets nothing outside staging, and nothing if a table to keep is missing", async () => {
    const competitions = await count("competitions");
    process.env["JUDOKISA_ENV"] = "production";
    assert.deepEqual(await reset(), { ok: false, code: "empty_unknown" });
    process.env["JUDOKISA_ENV"] = "staging";
    await db.pool().query("ALTER TABLE app_clients RENAME TO moved");
    assert.deepEqual(await reset(), { ok: false, code: "empty_unknown" });
    await db.pool().query("ALTER TABLE moved RENAME TO app_clients");
    assert.equal(await count("competitions"), competitions);
  });

  it("tells why the sample data or its results were refused in a reset", async () => {
    const results = readdirSync(join(folder, "results")).map((name) =>
      join(folder, "results", name),
    );
    const texts = results.map((path) => readFileSync(path, "utf8"));
    for (const path of results) writeFileSync(path, "{}");
    assert.deepEqual(await reset(), { ok: false, code: "results_files_refused" });
    results.forEach((path, index) => {
      writeFileSync(path, texts[index] ?? "");
    });

    const seedFile = join(folder, "seed", "9999-fails.json");
    writeFileSync(seedFile, "[]");
    const answer = await reset();
    rmSync(seedFile);
    assert.ok(!answer.ok);
    assert.match(answer.code, /^load_9999-fails\.json: /);

    // Stopped halfway, so the next run continues.
    assert.ok((await reset()).ok);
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
