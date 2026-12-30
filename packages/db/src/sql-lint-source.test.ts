import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lintSource } from "../bin/sql-lint-source.ts";

const rulesOf = (source: string) => lintSource("a.ts", source).map((issue) => issue.rule);

describe("SQL subset lint of application code", () => {
  for (const [rule, source] of [
    ["no-truncate", `tx.query("TRUNCATE entries")`],
    ["no-truncate", `tx.query(\`truncate table \${name} cascade\`)`],
    ["no-truncate", `tx.query("SELECT 1; TRUNCATE a, b")`],
    ["no-temporary-or-copied-table", `tx.query("CREATE TEMP TABLE t (id uuid)")`],
    ["no-temporary-or-copied-table", `tx.query("CREATE TABLE t AS " + "SELECT * FROM a")`],
    ["no-temporary-or-copied-table", `tx.query("SELECT * INTO copy FROM a")`],
    ["no-isolation-level", `connection.query("BEGIN ISOLATION LEVEL READ COMMITTED")`],
    ["no-isolation-level", `tx.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE")`],
    ["no-isolation-level", `tx.query("SET default_transaction_isolation = 'read committed'")`],
    [
      "no-isolation-level",
      `const o = { options: "-c default_transaction_isolation=serializable" }`,
    ],
    ["no-isolation-level", `const o = "-c default_transaction_isolation=read\\\\ committed"`],
    ["no-database", `pool.query(\`CREATE DATABASE \${name}\`)`],
    ["no-index", `tx.query("CREATE INDEX i ON a (b)")`],
    ["no-array-column", `tx.query("CREATE TABLE IF NOT EXISTS a (tags text[])")`],
    ["not-valid", `tx.query("ALTER TABLE a ADD COLUMN b uuid REFERENCES c (id)")`],
    ["no-stored-procedure", `tx.query("DO $$ BEGIN END $$")`],
  ] as const) {
    it(`${rule}: ${source}`, () => {
      assert.ok(rulesOf(source).includes(rule), `expected ${rule} in ${rulesOf(source).join()}`);
    });
  }

  it("accepts what application code does on DSQL", () => {
    for (const source of [
      `tx.query("INSERT INTO a (id) VALUES ($1) ON CONFLICT DO NOTHING")`,
      `tx.query("SELECT id FROM a WHERE b = ANY($1::uuid[]) FOR UPDATE")`,
      `tx.query("WITH x AS (SELECT 1) INSERT INTO a SELECT * FROM x")`,
      `tx.query("UPDATE a SET b = 'TRUNCATE'")`,
      `connection.query("BEGIN ISOLATION LEVEL REPEATABLE READ")`,
      `connection.query("COMMIT")`,
      `tx.query("GRANT SELECT, TRUNCATE ON a TO b")`,
      `tx.query("SELECT current_setting('transaction_isolation') AS level")`,
      `const help = "Do not retry. Truncate the name to 80 characters."`,
      `// TRUNCATE entries\nconst a = 1`,
    ])
      assert.deepEqual(rulesOf(source), [], source);
  });

  it("reports the line where the text starts", () => {
    assert.deepEqual(
      lintSource("a.ts", `const a = 1;\n\ntx.query(\n  "TRUNCATE a",\n);`).map((i) => i.line),
      [4],
    );
  });
});
