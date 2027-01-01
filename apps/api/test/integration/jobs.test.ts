// The shared rules of scheduled jobs (ADR-0011) on a real database, with a small test-only job.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, testClock, type Tx } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { runCli } from "../../src/jobs/cli.ts";
import type { DueStep, Job } from "../../src/jobs/job.ts";
import { runJobs } from "../../src/jobs/runner.ts";
import { stubDelivery } from "../../src/notifications/adapters/stub.ts";
import type { Notifications } from "../../src/notifications/service.ts";

const db = throwAwayDatabase();
const clock = testClock(new Date("2026-11-22T05:00:00+02:00"));
const DAY = 86_400_000;
const id = (n: number) => `0193a5c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** Stands for personal data: it must never reach a log line. */
const NOTE = "Eetu Lehtinen";

/** Closes the test items whose time has passed. An item with quantity 13 breaks a constraint. */
function closeItems(options: Partial<DueStep<{ id: string }>> = {}): Job {
  return {
    name: "close-items",
    run: (run) =>
      run.eachDue<{ id: string }>({
        name: "close_items.close",
        find: async (database, now) => {
          const { rows } = await database.query<{ id: string }>(
            "SELECT id FROM test_items WHERE closed_at IS NULL AND due_at <= $1 ORDER BY id",
            [now],
          );
          return rows.map((row) => row.id);
        },
        lockDue: async (tx, ids, now) => {
          const { rows } = await tx.query<{ id: string }>(
            `SELECT id FROM test_items
              WHERE id = ANY($1) AND closed_at IS NULL AND due_at <= $2 FOR UPDATE`,
            [ids, now],
          );
          return rows;
        },
        change: async (tx, rows, now) => {
          await tx.query(
            "UPDATE test_items SET closed_at = $2, quantity = quantity + 1 WHERE id = ANY($1)",
            [rows.map((row) => row.id), now],
          );
          await run.audit(
            tx,
            rows.map((row) => ({
              occurredAt: now,
              action: "test_item_closed",
              entityType: "test_item",
              entityId: row.id,
              before: { closedAt: null },
              after: { closedAt: now.toISOString() },
            })),
          );
          for (const row of rows) {
            await run.notifications.notify(tx, {
              id: "competitionCancelled",
              competitionId: row.id,
            });
          }
        },
        ...options,
      }),
  };
}

/** Records each notice in the caller's transaction, like the outbox will. */
const notifications: Notifications = {
  notify: async (tx: Tx, event) => {
    await tx.query("INSERT INTO test_notices (id, item_id) VALUES ($1, $2)", [
      randomUUID(),
      event.id === "competitionCancelled" ? event.competitionId : null,
    ]);
  },
};

async function run(jobs: readonly Job[]) {
  const lines: string[] = [];
  const results = await runJobs(jobs, {
    services: {
      clock,
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
      notifications,
    },
    log: createLogger({ sink: (line) => lines.push(line) }),
  });
  return {
    results,
    lines,
    logged: lines.map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

const addItem = (n: number, dueAt = clock.now(), quantity = 1) =>
  db
    .pool()
    .query("INSERT INTO test_items (id, due_at, quantity, note) VALUES ($1, $2, $3, $4)", [
      id(n),
      dueAt,
      quantity,
      NOTE,
    ]);

async function ids(sql: string): Promise<string[]> {
  const { rows } = await db.pool().query<{ id: string }>(sql);
  return rows.map((row) => row.id);
}
const closed = () => ids("SELECT id FROM test_items WHERE closed_at IS NOT NULL ORDER BY id");
const notices = () => ids("SELECT item_id AS id FROM test_notices ORDER BY item_id");
const audited = () => ids("SELECT entity_id AS id FROM audit_entries ORDER BY entity_id");

/** Each item was closed, audited and told about exactly once. */
async function assertClosedOnce(...expected: number[]) {
  const all = expected.map(id);
  assert.deepEqual(await closed(), all);
  assert.deepEqual(await notices(), all);
  assert.deepEqual(await audited(), all);
}

describe("scheduled jobs", () => {
  before(async () => {
    await migrate(
      createTransactionRunner(db.pool()),
      clock,
      join(import.meta.dirname, "../../../../packages/db/migrations"),
    );
    await db.pool().query(
      `CREATE TABLE test_items (id uuid PRIMARY KEY, due_at timestamptz NOT NULL,
         closed_at timestamptz, quantity int NOT NULL CONSTRAINT not_fourteen CHECK (quantity <> 14),
         note text NOT NULL)`,
    );
    await db.pool().query("CREATE TABLE test_notices (id uuid PRIMARY KEY, item_id uuid NOT NULL)");
  });
  beforeEach(async () => {
    clock.set(new Date("2026-11-22T05:00:00+02:00"));
    for (const table of ["test_items", "test_notices", "audit_entries"]) {
      await db.pool().query(`DELETE FROM ${table}`);
    }
  });

  it("handles only what is due, and a second run finds nothing to do", async () => {
    await addItem(1);
    await addItem(2, new Date(clock.now().getTime() + 1));
    const first = await run([closeItems()]);
    assert.deepEqual(first.results, [
      { job: "close-items", ok: true, changed: 1, skipped: 0, failed: 0 },
    ]);
    const second = await run([closeItems()]);
    assert.deepEqual(second.results, [
      { job: "close-items", ok: true, changed: 0, skipped: 0, failed: 0 },
    ]);
    await assertClosedOnce(1);
  });

  it("a missed night is caught up by the next run, by the injected clock", async () => {
    await addItem(1, new Date(clock.now().getTime() + DAY));
    await addItem(2, new Date(clock.now().getTime() + 2 * DAY));
    await run([closeItems()]);
    assert.deepEqual(await closed(), []);
    clock.advance(3 * DAY);
    await run([closeItems()]);
    await assertClosedOnce(1, 2);
  });

  it("writes audit entries with no acting account and the job in via", async () => {
    await addItem(1);
    await run([closeItems()]);
    const { rows } = await db
      .pool()
      .query("SELECT actor_account_id, actor_app_client_id, via, action FROM audit_entries");
    assert.deepEqual(rows, [
      {
        actor_account_id: null,
        actor_app_client_id: null,
        via: "job:close-items",
        action: "test_item_closed",
      },
    ]);
  });

  for (const batchSize of [1, 500]) {
    it(`two overlapping runs handle each record once, ${String(batchSize)} per transaction`, async () => {
      for (const n of [1, 2, 3]) await addItem(n);
      // Both runs hold a snapshot in which the first items are due before either may lock them.
      let waiting = 2;
      const both = Promise.withResolvers<undefined>();
      const base = closeItems();
      const overlapping: Job = {
        name: base.name,
        run: (jobRun) => {
          let first = true;
          return base.run({
            ...jobRun,
            eachDue: (step) =>
              jobRun.eachDue({
                ...step,
                batchSize,
                lockDue: async (tx, due, now) => {
                  if (first) {
                    first = false;
                    await tx.query("SELECT count(*) FROM test_items");
                    if (--waiting === 0) both.resolve(undefined);
                    await both.promise;
                  }
                  return step.lockDue(tx, due, now);
                },
              }),
          });
        },
      };
      const runs = await Promise.all([run([overlapping]), run([overlapping])]);
      const results = runs.flatMap((one) => one.results);
      assert.ok(results.every((result) => result.ok));
      assert.equal(
        results.reduce((sum, result) => sum + result.changed, 0),
        3,
      );
      assert.equal(
        results.reduce((sum, result) => sum + result.skipped, 0),
        3,
      );
      await assertClosedOnce(1, 2, 3);
    });

    it(`one bad record is skipped and fails the run, ${String(batchSize)} per transaction`, async () => {
      await addItem(1);
      await addItem(2, clock.now(), 13);
      await addItem(3);
      const { results, lines, logged } = await run([closeItems({ batchSize })]);
      assert.deepEqual(results, [
        { job: "close-items", ok: false, changed: 2, skipped: 0, failed: 1 },
      ]);
      await assertClosedOnce(1, 3);

      const failures = logged.filter((line) => line["event"] === "job.record_failed");
      assert.equal(failures.length, 1);
      assert.equal(failures[0]?.["recordId"], id(2));
      assert.equal(failures[0]["sqlState"], "sqlstate_23514");
      // PostgreSQL's error quotes the failing row, with the note in it.
      assert.doesNotMatch(lines.join("\n"), /Lehtinen|not_fourteen|rejectedFields|invalid_/);
      for (const line of logged) assert.equal(line["requestId"], logged[0]?.["requestId"]);
    });
  }

  it("skips a record that stopped being due after it was found", async () => {
    await addItem(1);
    const job = closeItems({
      find: async () => {
        await db
          .pool()
          .query("UPDATE test_items SET due_at = $1", [new Date(clock.now().getTime() + DAY)]);
        return [id(1)];
      },
    });
    const { results } = await run([job]);
    assert.deepEqual(results, [
      { job: "close-items", ok: true, changed: 0, skipped: 1, failed: 0 },
    ]);
    await assertClosedOnce();
  });

  it("a failing job doesn't stop the next one, and logs no error message", async () => {
    await addItem(1);
    const broken: Job = {
      name: "broken",
      run: () => Promise.reject(new Error(`No address for ${NOTE}`)),
    };
    const { results, lines, logged } = await run([broken, closeItems()]);
    assert.deepEqual(
      results.map((result) => [result.job, result.ok]),
      [
        ["broken", false],
        ["close-items", true],
      ],
    );
    await assertClosedOnce(1);
    assert.equal(logged.at(-1)?.["event"], "jobs.run_failed");
    assert.doesNotMatch(lines.join("\n"), /Lehtinen/);
  });

  it("pnpm job runs one job or all of them by JUDOKISA_CLOCK, and exits with an error if one fails", async () => {
    const env = { JUDOKISA_ENV: "local", ...db.env() };
    const broken: Job = { name: "broken", run: () => Promise.reject(new Error("broken")) };
    const cli = (name: string, more: Record<string, string> = {}) =>
      runCli({
        args: [name],
        env: { ...env, ...more },
        jobs: [broken, closeItems({ change: closeOnly })],
        delivery: () => stubDelivery,
        print: () => assert.fail("nothing to refuse"),
        logSink: () => undefined,
      });
    const closeOnly: DueStep<{ id: string }>["change"] = async (tx, rows, now) => {
      await tx.query("UPDATE test_items SET closed_at = $2 WHERE id = ANY($1)", [
        rows.map((row) => row.id),
        now,
      ]);
    };
    await addItem(1, new Date("2090-01-01T00:00:00+02:00"));
    assert.equal(await cli("close-items"), 0);
    assert.deepEqual(await closed(), []);
    const later = { JUDOKISA_CLOCK: "2090-01-01T05:00:00+02:00" };
    assert.equal(await cli("broken", later), 1);
    assert.deepEqual(await closed(), []);
    assert.equal(await cli("nightly", later), 1);
    assert.deepEqual(await closed(), [id(1)]);
  });
});
