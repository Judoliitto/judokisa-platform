// What the log says when the database fails in a way that no code expects (#1032), against real
// PostgreSQL: the database has no tables, as staging's had before its first migrations.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTransactionRunner, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

// On DSQL the test files share a schema that has the tables, so this one needs its own.
const db = throwAwayDatabase({ ownTables: true });

describe("an unexpected database error", () => {
  it("BR-PRV-010: is logged with its SQLSTATE and the place in our code, without its message", async () => {
    const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
    const lines: string[] = [];
    const app = createApp({
      routes,
      access: "open",
      services: {
        ...testIntegrations(clock),
        clock,
        db: db.pool(),
        transactions: createTransactionRunner(db.pool()),
      },
      logSink: (line) => lines.push(line),
    });
    const response = await app.request("/api/v1/competitions");
    assert.equal(response.status, 500);

    const logged = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    const failure = logged.find(({ event }) => event === "api.unhandled_error");
    assert.equal(failure?.["errorType"], "DatabaseError");
    assert.equal(failure["sqlState"], "sqlstate_42p01");
    // The query's own file: not the pg library, nor the wrapper that retries reads.
    assert.match(String(failure["errorAt"]), /^calendar-repository\.ts:\d+:\d+$/);
    assert.doesNotMatch(lines.join("\n"), /does not exist|relation|rejectedFields/);
  });
});
