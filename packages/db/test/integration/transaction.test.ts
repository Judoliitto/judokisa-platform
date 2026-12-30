import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTransactionRunner, type RetryInfo } from "../../src/transaction.ts";
import { onDsql, throwAwayDatabase } from "./helpers.ts";

const db = throwAwayDatabase({ ownTables: true });

describe("retry wrapper against PostgreSQL", () => {
  it("retries a real serialization failure at REPEATABLE READ (BR-DEV-008)", async () => {
    const pool = db.pool();
    // The test pool defaults to READ COMMITTED, where this would not conflict at all.
    await pool.query("CREATE TABLE counters (id text PRIMARY KEY, n int NOT NULL)");
    await pool.query("INSERT INTO counters VALUES ('a', 0)");

    const retries: RetryInfo[] = [];
    const runner = createTransactionRunner(pool, {
      sleep: () => Promise.resolve(),
      onRetry: (info) => retries.push(info),
    });
    const other = createTransactionRunner(pool);

    let runs = 0;
    await runner.write("counter.increment", async (tx) => {
      runs += 1;
      const { rows } = await tx.query<{ n: number }>("SELECT n FROM counters WHERE id = 'a'");
      if (runs === 1) {
        // Another writer commits after this transaction took its snapshot.
        await other.write("counter.increment", (tx2) =>
          tx2.query("UPDATE counters SET n = n + 1 WHERE id = 'a'"),
        );
      }
      await tx.query("UPDATE counters SET n = $1 WHERE id = 'a'", [(rows[0]?.n ?? 0) + 1]);
    });

    assert.equal(runs, 2);
    assert.deepEqual(retries, [
      { name: "counter.increment", attempt: 1, code: "40001", forced: false },
    ]);
    const { rows } = await pool.query<{ n: number }>("SELECT n FROM counters WHERE id = 'a'");
    assert.equal(rows[0]?.n, 2);
  });

  it("rolls back a forced first attempt, so the row is written once", async () => {
    const pool = db.pool();
    await pool.query("CREATE TABLE entries (id text PRIMARY KEY)");
    const runner = createTransactionRunner(pool, {
      sleep: () => Promise.resolve(),
      forcedConflicts: ["entry.create"],
    });
    let runs = 0;
    await runner.write("entry.create", async (tx) => {
      runs += 1;
      await tx.query("INSERT INTO entries VALUES ('e1')");
    });
    assert.equal(runs, 2);
    const { rows } = await pool.query("SELECT id FROM entries");
    assert.equal(rows.length, 1);
  });
});

// DSQL has only REPEATABLE READ.
describe("test database", { skip: onDsql }, () => {
  it("defaults to READ COMMITTED, so the wrapper's REPEATABLE READ is what makes conflicts", async () => {
    const { rows } = await db
      .pool()
      .query<{ level: string }>("SELECT current_setting('transaction_isolation') AS level");
    assert.equal(rows[0]?.level, "read committed");
  });
});
