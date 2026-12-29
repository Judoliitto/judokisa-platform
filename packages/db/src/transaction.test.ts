import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createTransactionRunner,
  forcedConflictsFromEnv,
  isConflict,
  TransactionAbortedError,
  TransactionConflictError,
  type Connection,
  type ConnectionSource,
  type RetryInfo,
  type TransactionOptions,
} from "./transaction.ts";

/** A fake database: records statements; `commitError` makes COMMITs fail in order. */
function fakeSource(outcomes: (Error | "rollback" | "ok")[] = []) {
  const commitOutcomes = [...outcomes];
  const log: string[] = [];
  const released: boolean[] = [];
  const source: ConnectionSource = {
    connect: () => {
      const connection: Connection = {
        query: (text) => {
          log.push(text);
          if (text === "COMMIT") {
            const outcome = commitOutcomes.shift() ?? "ok";
            if (outcome instanceof Error) return Promise.reject(outcome);
            return Promise.resolve({
              rows: [],
              rowCount: null,
              command: outcome === "rollback" ? "ROLLBACK" : "COMMIT",
            });
          }
          return Promise.resolve({ rows: [], rowCount: 0, command: text.split(" ")[0] ?? "" });
        },
        release: (destroy) => {
          released.push(destroy === true);
        },
      };
      return Promise.resolve(connection);
    },
  };
  return { source, log, released };
}

function serializationFailure() {
  return Object.assign(new Error("could not serialize access due to concurrent update"), {
    code: "40001",
  });
}

const noSleep = () => Promise.resolve();

describe("retry wrapper", () => {
  it("commits a successful transaction once at REPEATABLE READ", async () => {
    const { source, log, released } = fakeSource();
    const runner = createTransactionRunner(source, { sleep: noSleep });
    let runs = 0;
    const result = await runner.write("entry.create", async (tx) => {
      runs += 1;
      await tx.query("INSERT INTO t VALUES ($1)", [1]);
      return "done";
    });
    assert.equal(result, "done");
    assert.equal(runs, 1);
    assert.deepEqual(log, [
      "BEGIN ISOLATION LEVEL REPEATABLE READ",
      "INSERT INTO t VALUES ($1)",
      "COMMIT",
    ]);
    assert.deepEqual(released, [false]);
  });

  it("retries after a forced conflict on the first attempt (test mode)", async () => {
    const { source, log } = fakeSource();
    const retries: RetryInfo[] = [];
    const runner = createTransactionRunner(source, {
      sleep: noSleep,
      forcedConflicts: ["entry.create"],
      onRetry: (info) => retries.push(info),
    });
    let runs = 0;
    const result = await runner.write("entry.create", async (tx) => {
      runs += 1;
      await tx.query("INSERT INTO t VALUES (1)");
      return runs;
    });
    assert.equal(result, 2);
    assert.deepEqual(retries, [{ name: "entry.create", attempt: 1, code: "40001", forced: true }]);
    // The first attempt ran and was rolled back, never committed.
    assert.deepEqual(log, [
      "BEGIN ISOLATION LEVEL REPEATABLE READ",
      "INSERT INTO t VALUES (1)",
      "ROLLBACK",
      "BEGIN ISOLATION LEVEL REPEATABLE READ",
      "INSERT INTO t VALUES (1)",
      "COMMIT",
    ]);
  });

  it("forces conflicts only on the named transactions", async () => {
    const { source } = fakeSource();
    const runner = createTransactionRunner(source, {
      sleep: noSleep,
      forcedConflicts: ["entry.create"],
    });
    let runs = 0;
    await runner.write("entry.cancel", () => {
      runs += 1;
      return Promise.resolve();
    });
    assert.equal(runs, 1);
  });

  it("retries a real serialization failure at commit", async () => {
    const { source } = fakeSource([serializationFailure(), "ok"]);
    const retries: RetryInfo[] = [];
    const runner = createTransactionRunner(source, {
      sleep: noSleep,
      onRetry: (info) => retries.push(info),
    });
    let runs = 0;
    await runner.write("entry.create", () => {
      runs += 1;
      return Promise.resolve();
    });
    assert.equal(runs, 2);
    assert.equal(retries[0]?.forced, false);
  });

  /** A runner whose every COMMIT conflicts, on a clock that only `sleep` and `work` move. */
  function alwaysConflicting(options: TransactionOptions, workMs = 0) {
    const failures = Array.from({ length: 100 }, serializationFailure);
    const { source, released } = fakeSource(failures);
    const waits: number[] = [];
    let time = 0;
    let runs = 0;
    const runner = createTransactionRunner(source, {
      random: () => 0.999,
      elapsed: () => time,
      sleep: (ms) => {
        // Nobody waits with a connection in hand.
        assert.equal(released.length, runs);
        waits.push(ms);
        time += ms;
        return Promise.resolve();
      },
      ...options,
    });
    const write = () =>
      runner.write("entry.create", () => {
        runs += 1;
        time += workMs;
        return Promise.resolve();
      });
    return { write, waits, failures, runs: () => runs, time: () => time };
  }

  it("gives up at the time limit with TransactionConflictError", async () => {
    const { write, waits, failures, runs } = alwaysConflicting({
      timeLimitMs: 50,
      baseDelayMs: 10,
      maxDelayMs: 15,
    });
    await assert.rejects(write(), (error: unknown) => {
      assert.ok(error instanceof TransactionConflictError);
      assert.equal(error.attempts, 4);
      assert.equal(error.transaction, "entry.create");
      assert.equal(error.cause, failures[3]);
      return true;
    });
    assert.equal(runs(), 4);
    // Exponential backoff with jitter, capped: 10, then min(20, 15). A fourth wait would end
    // past the limit, so it isn't started.
    assert.deepEqual(waits, [9, 14, 14]);
  });

  it("outlasts a burst by default, and still gives up within about 10 seconds", async () => {
    const { write, runs, time } = alwaysConflicting({}, 100);
    await assert.rejects(write(), TransactionConflictError);
    assert.ok(runs() > 15, String(runs()));
    assert.ok(time() <= 10_100, String(time()));
  });

  it("runs the first attempt whatever the limit, and refuses a limit that never ends", async () => {
    const { write, runs } = alwaysConflicting({ timeLimitMs: 0 });
    await assert.rejects(write(), TransactionConflictError);
    assert.equal(runs(), 1);
    for (const timeLimitMs of [-1, NaN, Infinity])
      assert.throws(() => alwaysConflicting({ timeLimitMs }), RangeError);
  });

  it("does not retry other errors and rolls back", async () => {
    const { source, log } = fakeSource();
    const runner = createTransactionRunner(source, { sleep: noSleep });
    let runs = 0;
    await assert.rejects(
      runner.write("entry.create", () => {
        runs += 1;
        return Promise.reject(Object.assign(new Error("unique violation"), { code: "23505" }));
      }),
      /unique violation/,
    );
    assert.equal(runs, 1);
    assert.equal(log.at(-1), "ROLLBACK");
  });

  it("retries when the queries sent after a conflict fail first", async () => {
    const { source, log } = fakeSource();
    const aborted = Object.assign(new Error("current transaction is aborted"), { code: "25P02" });
    const answers = [serializationFailure(), aborted];
    const failing: ConnectionSource = {
      connect: async () => {
        const connection = await source.connect();
        return {
          release: (destroy) => {
            connection.release(destroy);
          },
          query: (text, values) => {
            const error = text.startsWith("UPDATE") ? answers.shift() : undefined;
            return error ? Promise.reject(error) : connection.query(text, values);
          },
        };
      },
    };
    const retries: RetryInfo[] = [];
    const runner = createTransactionRunner(failing, {
      sleep: noSleep,
      onRetry: (info) => retries.push(info),
    });
    await runner.write("entry.create", async (tx) => {
      // The conflict takes longer to arrive, as it comes from a function inside another.
      const nested = Promise.all([Promise.all([tx.query("UPDATE a")])]);
      await Promise.all([nested, tx.query("UPDATE b")]);
    });
    assert.deepEqual(
      retries.map(({ code }) => code),
      ["40001"],
    );
    assert.equal(log.at(-1), "COMMIT");
  });

  it("reports a transaction that COMMIT found aborted", async () => {
    const { source } = fakeSource(["rollback"]);
    const runner = createTransactionRunner(source, { sleep: noSleep });
    await assert.rejects(
      runner.write("entry.create", () => Promise.resolve()),
      TransactionAbortedError,
    );
  });

  it("destroys a connection whose ROLLBACK fails", async () => {
    const released: boolean[] = [];
    const source: ConnectionSource = {
      connect: () =>
        Promise.resolve({
          query: (text) =>
            text === "ROLLBACK"
              ? Promise.reject(new Error("connection lost"))
              : Promise.resolve({ rows: [], rowCount: 0 }),
          release: (destroy) => {
            released.push(destroy === true);
          },
        }),
    };
    const runner = createTransactionRunner(source, { sleep: noSleep });
    await assert.rejects(runner.write("entry.create", () => Promise.reject(new Error("boom"))));
    assert.deepEqual(released, [true]);
  });

  it("treats PostgreSQL and DSQL conflict codes as conflicts", () => {
    for (const code of ["40001", "40P01", "OC000", "OC001"]) assert.ok(isConflict({ code }));
    for (const code of ["23505", "42P01", undefined]) assert.ok(!isConflict({ code }));
    assert.ok(!isConflict(null));
  });

  it("accepts only code-like transaction names", async () => {
    const { source } = fakeSource();
    const runner = createTransactionRunner(source, { sleep: noSleep });
    await assert.rejects(
      runner.write("Sanna Lehtinen", () => Promise.resolve()),
      TypeError,
    );
    assert.throws(() => createTransactionRunner(source, { forcedConflicts: ["Bad name"] }));
  });
});

describe("forced conflicts from the environment", () => {
  it("reads the names locally and in preview", () => {
    assert.deepEqual(
      forcedConflictsFromEnv({
        JUDOKISA_ENV: "local",
        JUDOKISA_FORCE_CONFLICTS: "entry.create, entry.cancel",
      }),
      ["entry.create", "entry.cancel"],
    );
    assert.deepEqual(
      forcedConflictsFromEnv({ JUDOKISA_ENV: "preview", JUDOKISA_FORCE_CONFLICTS: "x.y" }),
      ["x.y"],
    );
  });

  it("is refused in staging, production and when JUDOKISA_ENV is missing (BR-DEV-005)", () => {
    for (const JUDOKISA_ENV of ["staging", "production", undefined]) {
      assert.throws(
        () => forcedConflictsFromEnv({ JUDOKISA_ENV, JUDOKISA_FORCE_CONFLICTS: "entry.create" }),
        /BR-DEV-005/,
      );
    }
  });

  it("is off when not set, in any environment", () => {
    assert.deepEqual(forcedConflictsFromEnv({ JUDOKISA_ENV: "production" }), []);
  });
});
