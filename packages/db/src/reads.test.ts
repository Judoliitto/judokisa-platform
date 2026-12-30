import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type pg from "pg";
import { isRead, ReadConflictError, retryingReads, type Reader } from "./reads.ts";

function conflict() {
  return Object.assign(new Error("schema has been updated by another transaction (OC001)"), {
    code: "40001",
  });
}

/** A fake database whose first queries fail with `errors`, in order. */
function fakeReader(errors: Error[]) {
  const calls: { text: string; values: unknown[] | undefined }[] = [];
  const source: Reader = {
    query: (text: string, values?: unknown[]) => {
      calls.push({ text, values });
      const error = errors[calls.length - 1];
      if (error) return Promise.reject(error);
      const result = { rows: [{ id: "a" }], rowCount: 1, command: "SELECT", oid: 0, fields: [] };
      return Promise.resolve(result as unknown as pg.QueryResult<never>);
    },
  };
  return { source, calls };
}

const sleep = () => Promise.resolve();
const select = "SELECT id FROM clubs WHERE id = $1";

describe("retry of reads outside a transaction", () => {
  it("tries a read that conflicts again, with the same values", async () => {
    const { source, calls } = fakeReader([conflict(), conflict()]);
    const { rows } = await retryingReads(source, { sleep }).query(select, ["a"]);
    assert.deepEqual(rows, [{ id: "a" }]);
    assert.deepEqual(calls, Array(3).fill({ text: select, values: ["a"] }));
  });

  it("gives up at the time limit with ReadConflictError", async () => {
    const cause = conflict();
    let now = 0;
    const { source, calls } = fakeReader(Array<Error>(100).fill(cause));
    const reads = retryingReads(source, {
      elapsed: () => now,
      random: () => 0.999,
      sleep: (milliseconds) => {
        now += milliseconds;
        return Promise.resolve();
      },
    });
    await assert.rejects(reads.query(select), (error) => {
      assert.ok(error instanceof ReadConflictError);
      assert.equal(error.attempts, calls.length);
      assert.equal(error.cause, cause);
      return true;
    });
    assert.ok(calls.length > 1);
    assert.ok(now > 2_000 && now < 3_000, `gave up after ${String(now)} ms`);
  });

  it("doesn't try other errors again", async () => {
    const error = Object.assign(new Error("undefined table"), { code: "42P01" });
    const { source, calls } = fakeReader([error]);
    await assert.rejects(retryingReads(source, { sleep }).query(select), error);
    assert.equal(calls.length, 1);
  });

  it("never repeats a statement that may write", async () => {
    for (const text of [
      "INSERT INTO clubs (id) VALUES ($1)",
      "UPDATE clubs SET name = $1",
      "WITH gone AS (DELETE FROM clubs RETURNING id) SELECT id FROM gone",
      "BEGIN",
    ]) {
      const error = conflict();
      const { source, calls } = fakeReader([error]);
      await assert.rejects(retryingReads(source, { sleep }).query(text), error);
      assert.equal(calls.length, 1, text);
    }
  });

  it("knows a read from a write", () => {
    for (const text of [
      select,
      "\n  select updated_at, deleted_at FROM entries",
      "WITH a AS (SELECT 1) SELECT * FROM a",
    ]) {
      assert.ok(isRead(text), text);
    }
    for (const text of [
      "SELECT id FROM clubs FOR UPDATE",
      "SELECT id FROM clubs FOR KEY SHARE",
      "SELECT id INTO copies FROM clubs",
      "with a as (insert into clubs values (1) returning id) select id from a",
      "GRANT SELECT ON clubs TO api",
      "SELECTED",
    ]) {
      assert.ok(!isRead(text), text);
    }
  });
});
