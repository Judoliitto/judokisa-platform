// Many simultaneous registrations for one competition (#451, ADR-0003's burst). Every entry write
// updates the competition's row, so all but one of the overlapping transactions conflict and run
// again. The burst sizes stay small enough for CI; the limits don't exist outside the test database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { before, beforeEach, describe, it, type TestContext } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  type Clock,
  type RetryInfo,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { localIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
// "Today" is 22.11.2026. Time passes, as the waiting list is ordered by it (BR-REG-015).
const TODAY = Date.parse("2026-11-22T10:00:00+02:00");
const clock: Clock = { now: () => new Date(TODAY + performance.now()) };

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const KAISA = id(4108);
const TALVIJUDO = id(202);
const MEN = id(40201);
const REGISTERED = 231;
/** 200 is ADR-0003's burst, for a run against DSQL (tools/dev/dsql-tests.mjs). */
const BURST = Number(process.env["JUDOKISA_TEST_BURST"] ?? 40);
/** A longer limit than the API's shows how long the whole burst takes when nobody is refused. */
const TIME_LIMIT_MS = Number(process.env["JUDOKISA_TEST_TIME_LIMIT"] ?? 10_000);

interface Result {
  outcome: string;
  id: string;
  status: "registered" | "waitlisted";
  queuePosition: number | null;
}

describe("a burst of registrations for one competition", () => {
  let app: ReturnType<typeof createApp>;
  let accessToken: string;
  let personIds: string[];
  let retries: RetryInfo[] = [];
  /** The answers other than 200. Checked last: the places must be right for the others too. */
  let refused: string[] = [];

  before(async () => {
    const transactions = createTransactionRunner(db.pool(), {
      timeLimitMs: TIME_LIMIT_MS,
      onRetry: (info) => retries.push(info),
    });
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    const identity = await localIdentity(clock, transactions);
    app = createApp({
      routes,
      services: { ...testIntegrations(clock), clock, db: db.pool(), identity, transactions },
      logSink: () => undefined,
    });
    ({ accessToken } = await identity.signIn(KAISA));
    // Generated competitors (sample-data.md §2.7) who are not in this competition.
    const { rows } = await db.pool().query<{ id: string }>(
      `SELECT id FROM persons WHERE id > $1 AND id NOT IN
         (SELECT p.person_id FROM entry_participants p JOIN entries e ON e.id = p.entry_id
           WHERE e.competition_id = $2)
        ORDER BY id LIMIT $3`,
      [id(100_000), TALVIJUDO, BURST],
    );
    personIds = rows.map((row) => row.id);
    assert.equal(personIds.length, BURST);
  });

  beforeEach(async () => {
    const pool = db.pool();
    await pool.query("DELETE FROM entry_participants WHERE entry_id > $1", [id(999_999)]);
    await pool.query("DELETE FROM entries WHERE id > $1", [id(999_999)]);
    await pool.query("UPDATE categories SET registered_count = 22 WHERE id = $1", [MEN]);
  });

  /** One request. `ms` is counted from `start`. */
  async function register(personId: string, start: number) {
    const response = await app.request(`/api/v1/competitions/${TALVIJUDO}/entries`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
      },
      body: JSON.stringify({
        entries: [
          {
            personId,
            categoryId: MEN,
            weightClass: "-81",
            clubId: null,
            contactEmail: "koti@example.com",
            acceptWarnings: true,
          },
        ],
      }),
    });
    const text = await response.text();
    return { status: response.status, text, ms: performance.now() - start };
  }

  /** One request per person, all at once, with the competition limited to `maxEntries`. */
  async function burst(maxEntries: number | null, t: TestContext): Promise<Result[]> {
    await db
      .pool()
      .query("UPDATE competitions SET registered_count = $2, max_entries = $3 WHERE id = $1", [
        TALVIJUDO,
        REGISTERED,
        maxEntries,
      ]);
    // What one query costs from here, as each registration makes over 20 of them in turn.
    const queries: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      const before = performance.now();
      await db.pool().query("SELECT 1");
      queries.push(performance.now() - before);
    }
    const query = queries.sort((a, b) => a - b)[10] ?? 0;
    retries = [];
    const cpu = process.cpuUsage();
    const start = performance.now();
    const answers = await Promise.all(personIds.map((personId) => register(personId, start)));
    // Near 100 % the test program itself is the limit, not the database.
    const { user, system } = process.cpuUsage(cpu);
    const cpuShare = Math.round((user + system) / 10 / (performance.now() - start));
    const attempts = answers.length + retries.length;
    const times = answers.map(({ ms }) => ms).sort((a, b) => a - b);
    const at = (part: number) => Math.round(times[Math.ceil(times.length * part) - 1] ?? 0);
    t.diagnostic(
      `${String(BURST)} requests: ${String(retries.length)} retries, most for one write ` +
        `${String(Math.max(0, ...retries.map(({ attempt }) => attempt)))}; ` +
        `median ${String(at(0.5))} ms, 95 % ${String(at(0.95))} ms, slowest ${String(at(1))} ms; ` +
        `refused ${String(answers.filter(({ status }) => status !== 200).length)}; ` +
        `one query ${query.toFixed(1)} ms; processor ${String(cpuShare)} %, ` +
        `${((user + system) / 1000 / attempts).toFixed(1)} ms for each attempt`,
    );
    refused = answers.filter(({ status }) => status !== 200).map(({ text }) => text);
    return answers.flatMap(({ status, text }) => {
      if (status !== 200) return [];
      const [result] = (JSON.parse(text) as { results: Result[] }).results;
      assert.ok(result);
      assert.equal(result.outcome, "succeeded", text);
      return [result];
    });
  }

  async function counts() {
    const { rows } = await db.pool().query<Record<string, number>>(
      `SELECT c.registered_count AS competition, k.registered_count - 22 AS category,
              (SELECT count(*)::int FROM entries
                WHERE competition_id = c.id AND status = 'registered' AND id > $3) AS added
         FROM competitions c JOIN categories k ON k.competition_id = c.id AND k.id = $2
        WHERE c.id = $1`,
      [TALVIJUDO, MEN, id(999_999)],
    );
    return rows[0];
  }

  it("without others, one request after another succeeds without a retry", async (t) => {
    await db
      .pool()
      .query("UPDATE competitions SET registered_count = $2, max_entries = NULL WHERE id = $1", [
        TALVIJUDO,
        REGISTERED,
      ]);
    retries = [];
    const times: number[] = [];
    for (const personId of personIds.slice(0, 20)) {
      const { status, text, ms } = await register(personId, performance.now());
      assert.equal(status, 200, text);
      times.push(ms);
    }
    // Only one of the overlapping writes commits, so a burst takes at least about this for each.
    const middle = times.sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0;
    t.diagnostic(`alone, requests: median ${middle.toFixed(0)} ms`);
    assert.deepEqual(retries, []);
  });

  it("BR-REG-014: with free places, every request succeeds", async (t) => {
    const results = await burst(null, t);
    assert.ok(results.every(({ status }) => status === "registered"));
    assert.deepEqual(await counts(), {
      competition: REGISTERED + results.length,
      category: results.length,
      added: results.length,
    });
    assert.deepEqual(refused, []);
  });

  it("AC-REG-012: for the last 5 places, 5 are registered and the rest wait in order", async (t) => {
    const results = await burst(REGISTERED + 5, t);
    assert.equal(results.filter(({ status }) => status === "registered").length, 5);
    assert.deepEqual(await counts(), { competition: REGISTERED + 5, category: 5, added: 5 });
    // Each waiting request was told a place of its own, without gaps.
    const waiting = results
      .filter(({ status }) => status === "waitlisted")
      .sort((a, b) => Number(a.queuePosition) - Number(b.queuePosition));
    assert.deepEqual(
      waiting.map(({ queuePosition }) => queuePosition),
      Array.from({ length: results.length - 5 }, (_, index) => index + 1),
    );
    // Promotion takes them in the same order (BR-REG-015).
    const { rows } = await db.pool().query<{ id: string }>(
      `SELECT id FROM entries WHERE competition_id = $1 AND status = 'waitlisted'
        ORDER BY waitlisted_at, id`,
      [TALVIJUDO],
    );
    assert.deepEqual(
      rows.map((row) => row.id),
      waiting.map((result) => result.id),
    );
    assert.deepEqual(refused, []);
  });
});
