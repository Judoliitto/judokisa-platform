// The `retention` job: addresses in the outbox are erased after 30 days (BR-NTF-011).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, testClock, uuidv7Generator } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { retention } from "../../src/jobs/retention.ts";
import { runJobs } from "../../src/jobs/runner.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const NOW = new Date("2026-11-22T05:00:00+02:00");
const clock = testClock(NOW);
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number, ms = 0) => new Date(NOW.getTime() - days * DAY + ms);
const nextId = uuidv7Generator(clock);

async function add(status: string, createdAt: Date, finishedAt: Date | null) {
  const id = nextId();
  await db.pool().query(
    `INSERT INTO outbound_messages (id, event_id, notification_id, event, site_url, records,
       language, channel, recipient_kind, recipient_id, recipient_email, status, attempts,
       next_attempt_at, finished_at, created_at, updated_at)
     VALUES ($1, $1, 'entriesChanged', '{}', 'http://localhost:5442', '{}', 'fi', 'email', 'account',
             $1, 'sanna.lehtinen@example.com', $2, 1, $3, $4, $5, $5)`,
    [id, status, finishedAt ? null : createdAt, finishedAt, createdAt],
  );
  return id;
}

async function run() {
  const lines: string[] = [];
  const [result] = await runJobs([retention], {
    services: {
      clock,
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
      ...testIntegrations(clock),
    },
    log: createLogger({ sink: (line) => lines.push(line) }),
  });
  assert.doesNotMatch(lines.join("\n"), /@/);
  return result;
}
const row = async (id: string) =>
  (
    await db.pool().query<{ status: string; recipient_email: string | null; finished_at: Date }>(
      `SELECT status, recipient_email, finished_at, next_attempt_at FROM outbound_messages
        WHERE id = $1`,
      [id],
    )
  ).rows[0];
const audits = async () =>
  (
    await db.pool().query<{
      action: string;
      via: string;
      actor_account_id: string | null;
      entity_type: string;
      entity_id: string;
      before: string | null;
      after: string;
    }>("SELECT * FROM audit_entries ORDER BY id")
  ).rows;
const counts = async () => (await audits()).map(({ after }) => JSON.parse(after) as unknown);

describe("retention job", () => {
  before(() =>
    migrate(
      createTransactionRunner(db.pool()),
      clock,
      join(import.meta.dirname, "../../../../packages/db/migrations"),
    ),
  );
  beforeEach(async () => {
    clock.set(NOW);
    await db.pool().query("DELETE FROM outbound_messages");
    await db.pool().query("DELETE FROM audit_entries");
  });

  it("AC-NTF-009: addresses of messages finished or stored 30 days ago are erased", async () => {
    const sent = await add("sent", ago(31), ago(30));
    const givenUp = await add("failed", ago(31), ago(30));
    const dropped = await add("dropped", ago(31), ago(30));
    const waiting = await add("queued", ago(30), null);
    const recent = await add("sent", ago(40), ago(30, 1));
    const young = await add("queued", ago(30, 1), null);
    assert.equal((await run())?.ok, true);

    for (const [id, status] of [
      [sent, "sent"],
      [givenUp, "failed"],
      [dropped, "dropped"],
      [waiting, "failed"],
    ] as const) {
      const found = await row(id);
      assert.deepEqual([found?.status, found?.recipient_email], [status, null]);
    }
    assert.deepEqual((await row(sent))?.finished_at, ago(30));
    assert.deepEqual((await row(waiting))?.finished_at, NOW);
    assert.match((await row(recent))?.recipient_email ?? "", /@/);
    assert.equal((await row(young))?.status, "queued");

    const [entry, ...more] = await audits();
    assert.equal(more.length, 0);
    assert.deepEqual(
      [entry?.action, entry?.via, entry?.actor_account_id, entry?.entity_type, entry?.before],
      ["retention.erase_message_addresses", "job:retention", null, "job_run", null],
    );
    assert.deepEqual(await counts(), [{ addressesErased: 4, messagesGivenUp: 1 }]);
  });

  it("BR-NTF-011: a message in a sender's hold is given up only after it", async () => {
    const MINUTE = 60_000;
    const at = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE);
    const waiting = async (nextAttemptAt: Date, updatedAt: Date) => {
      const id = await add("queued", ago(30), null);
      await db
        .pool()
        .query("UPDATE outbound_messages SET next_attempt_at = $2, updated_at = $3 WHERE id = $1", [
          id,
          nextAttemptAt,
          updatedAt,
        ]);
      return id;
    };
    // Claimed a moment ago, and held for 5 minutes.
    const held = await waiting(at(4), at(-1));
    // Failed a while ago: waits for a next attempt that no sender will make.
    const retrying = await waiting(at(50), at(-10));
    await run();
    assert.equal((await row(held))?.status, "queued");
    assert.match((await row(held))?.recipient_email ?? "", /@/);
    assert.deepEqual(
      [(await row(retrying))?.status, (await row(retrying))?.recipient_email],
      ["failed", null],
    );
    clock.set(at(4));
    await run();
    assert.deepEqual(
      [(await row(held))?.status, (await row(held))?.recipient_email],
      ["failed", null],
    );
  });

  it("AC-NTF-009: a second run finds nothing, and a missed night is caught up", async () => {
    await add("sent", ago(20), ago(20));
    await run();
    assert.deepEqual(await counts(), []);
    clock.advance(15 * DAY);
    await run();
    await run();
    assert.deepEqual(await counts(), [{ addressesErased: 1, messagesGivenUp: 0 }]);
  });

  it("BR-PRV-008: writes one audit entry per batch of 500, about the same run", async () => {
    await db.pool().query(
      `INSERT INTO outbound_messages (id, event_id, notification_id, event, site_url, records,
         language, channel, recipient_kind, recipient_id, recipient_email, status, attempts,
         finished_at, created_at, updated_at)
       SELECT gen_random_uuid(), gen_random_uuid(), 'entriesChanged', '{}', 'http://localhost:5442',
              '{}', 'fi', 'email', 'account', gen_random_uuid(), 'sanna.lehtinen@example.com',
              'sent', 1, $1, $1, $1 FROM generate_series(1, 501)`,
      [ago(30)],
    );
    assert.equal((await run())?.changed, 501);
    assert.equal((await audits()).length, 2);
    // Both entries have the same time, so their order is not certain.
    assert.deepEqual(
      new Set(await counts()),
      new Set([
        { addressesErased: 500, messagesGivenUp: 0 },
        { addressesErased: 1, messagesGivenUp: 0 },
      ]),
    );
    assert.equal(new Set((await audits()).map((entry) => entry.entity_id)).size, 1);
  });

  it("two runs at once count each address once", async () => {
    for (let n = 0; n < 5; n += 1) await add("sent", ago(30), ago(30));
    await Promise.all([run(), run()]);
    assert.deepEqual(await counts(), [{ addressesErased: 5, messagesGivenUp: 0 }]);
  });

  it("an address is not erased without its audit entry", async () => {
    const id = await add("sent", ago(30), ago(30));
    await db
      .pool()
      .query(
        "ALTER TABLE audit_entries ADD CONSTRAINT test_refuse CHECK (action = 'none') NOT VALID",
      );
    try {
      assert.equal((await run())?.ok, false);
      assert.match((await row(id))?.recipient_email ?? "", /@/);
    } finally {
      await db.pool().query("ALTER TABLE audit_entries DROP CONSTRAINT test_refuse");
    }
  });
});
