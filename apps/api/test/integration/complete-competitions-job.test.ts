// The nightly `complete-competitions` job (features/competitions.md BR-CMP-022, NTF-CMP-004).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import type { AccountPrincipal } from "@judokisa/authz";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type ConnectionSource,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { changeStatus } from "../../src/competitions/status.ts";
import { completeCompetitions } from "../../src/jobs/complete-competitions.ts";
import { runJobs } from "../../src/jobs/runner.ts";
import type { NotificationDelivery } from "../../src/notifications/delivery.ts";
import type { Email } from "../../src/notifications/email.ts";
import type { NotificationMessage } from "../../src/notifications/message.ts";
import { outboxDelivery } from "../../src/notifications/outbox.ts";
import { createSender } from "../../src/notifications/sender.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");

const id = (tail: number) => `0193a5c0-0000-7000-8000-${String(tail).padStart(12, "0")}`;
const [LAHTI, TAMPERE, ROVANIEMI, POHJOISEN] = [id(201), id(202), id(203), id(204)];
const [ESPOO, SM, SAVON, VANTAA] = [id(205), id(206), id(207), id(208)];
const [AURAJOKI, PORVOO] = [id(209), id(210)];
/** Manages Lahti in the seed. Tampere has no staff there. */
const LEENA = id(4106);
const leenaEmail = "leena.virtanen@example.com";
const siteUrl = "http://localhost:5477";

/** The nightly run on the 7th day after Tampereen Talvijudo 2026 ended. */
const TAMPERE_DUE = new Date("2026-12-19T05:00:00+02:00");
/** The same for Lahden Marraskuun Judo 2026, when nothing else is due. */
const LAHTI_DUE = new Date("2026-11-29T05:00:00+02:00");
const clock = testClock(TAMPERE_DUE);

const TABLES = ["competitions", "competition_staff", "audit_entries", "outbound_messages"];

const recording: NotificationDelivery = {
  enqueue: async (tx, _event, messages) => {
    for (const message of messages)
      await tx.query("INSERT INTO recorded_messages (message) VALUES ($1)", [
        JSON.stringify(message),
      ]);
  },
};

const query = async (sql: string, values: unknown[] = []) =>
  (await db.pool().query<Record<string, unknown>>(sql, values)).rows;
const recorded = async () =>
  (await query("SELECT message FROM recorded_messages")).map(
    (row) => JSON.parse(String(row["message"])) as NotificationMessage,
  );
const competition = async (competitionId: string) => {
  const [row] = await query(
    `SELECT status, completed_at AS at, completed_by_account_id AS by, updated_at AS version
       FROM competitions WHERE id = $1`,
    [competitionId],
  );
  assert.ok(row);
  return row as { status: string; at: Date | null; by: string | null; version: Date };
};
const statusOf = async (competitionId: string) => (await competition(competitionId)).status;
const completions = () =>
  query(
    `SELECT entity_id AS id, entity_type AS type, actor_account_id AS actor, via,
            before::json AS before, after::json AS after
       FROM audit_entries WHERE action = 'competition_completed' ORDER BY occurred_at, entity_id`,
  );
const manage = (competitionId: string, accountId = LEENA) =>
  query(
    `INSERT INTO competition_staff (id, account_id, competition_id, role)
     VALUES ($1, $2, $3, 'competition_manager')`,
    [id(4977), accountId, competitionId],
  );

/** Calls `once` one time, before the first statement that matches, on another connection. */
function runnerWith(matches: RegExp, once: () => Promise<unknown>) {
  let done = false;
  const source: ConnectionSource = {
    connect: async () => {
      const connection = await db.pool().connect();
      return {
        query: async (text, values) => {
          if (!done && matches.test(text)) {
            done = true;
            await once();
          }
          return connection.query(text, values);
        },
        release: (destroy) => {
          connection.release(destroy);
        },
      };
    },
  };
  return { transactions: createTransactionRunner(source), reached: () => done };
}

async function run(
  transactions: TransactionRunner = createTransactionRunner(db.pool()),
  delivery = recording,
) {
  const lines: string[] = [];
  const [result] = await runJobs([completeCompetitions], {
    services: {
      clock,
      db: db.pool(),
      transactions,
      notifications: createNotifications({ clock, delivery }),
    },
    log: createLogger({ sink: (line) => lines.push(line) }),
  });
  assert.ok(result);
  // Hard rule 2.
  assert.doesNotMatch(lines.join("\n"), /@|Leena|Virtanen|Judo 2026/);
  return result;
}

/** Leena completes by hand, through the same function as the API, with the version read now. */
async function completeByHand(
  competitionId: string,
  { at, transactions }: { at: Date; transactions?: TransactionRunner },
) {
  const actor: AccountPrincipal = {
    kind: "account",
    accountId: LEENA,
    personId: id(4006),
    age: null,
    referee: false,
    federationRoles: [],
    competitionRoles: [],
    clubRoles: [],
    guardianFor: [],
  };
  const { version } = await competition(competitionId);
  return changeStatus(
    transactions ?? createTransactionRunner(db.pool()),
    testClock(at),
    { actor, competitionId, ifMatch: `"${String(version.getTime())}"` },
    { kind: "complete" },
    createNotifications({ clock, delivery: recording }),
  );
}

describe("complete-competitions job", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    await query("CREATE TABLE recorded_messages (message text NOT NULL)");
    await snapshotTables(db.pool(), [...TABLES, "recorded_messages"]);
  });
  beforeEach(async () => {
    clock.set(TAMPERE_DUE);
    await restoreTables(db.pool(), [...TABLES, "recorded_messages"]);
  });

  it("AC-CMP-022: completes it with no completing account and tells its managers", async () => {
    await manage(TAMPERE);
    const before = await competition(TAMPERE);
    const result = await run();
    // Lahti, which ended earlier and nobody completed, is caught up in the same run.
    assert.deepEqual([result.ok, result.changed], [true, 2]);
    const completed = await competition(TAMPERE);
    assert.deepEqual(
      [completed.status, completed.at, completed.by],
      ["completed", TAMPERE_DUE, null],
    );
    assert.ok(completed.version > before.version, "an open edit form must get 412");
    assert.deepEqual(
      (await completions()).find((entry) => entry["id"] === TAMPERE),
      {
        id: TAMPERE,
        type: "competition",
        actor: null,
        via: "job:complete-competitions",
        before: { status: "published", completedAt: null, completedByAccountId: null },
        after: {
          status: "completed",
          completedAt: TAMPERE_DUE.toISOString(),
          completedByAccountId: null,
        },
      },
    );
    assert.deepEqual(
      (await recorded()).filter((message) => message.records["competitionId"]?.[0] === TAMPERE),
      [
        {
          notificationId: "competitionAutoCompleted",
          recipient: { kind: "account", accountId: LEENA },
          language: "fi",
          records: { competitionId: [TAMPERE] },
        },
      ],
    );
  });

  it("BR-CMP-022: not on the 6th day after the end, but from midnight of the 7th", async () => {
    clock.set(new Date("2026-12-18T23:59:59+02:00"));
    await run();
    assert.equal(await statusOf(TAMPERE), "published");
    clock.set(new Date("2026-12-19T00:00:00+02:00"));
    assert.equal((await run()).changed, 1);
    assert.equal(await statusOf(TAMPERE), "completed");
  });

  it("BR-CMP-022: the 7 days of a two-day competition count from its last day", async () => {
    clock.set(new Date("2027-04-24T05:00:00+03:00"));
    await run();
    assert.equal(await statusOf(SM), "published");
    clock.set(new Date("2027-04-25T05:00:00+03:00"));
    assert.equal((await run()).changed, 1);
    assert.equal(await statusOf(SM), "completed");
  });

  it("completes only published ones, and leaves drafts, cancelled and completed alone", async () => {
    const others = [ESPOO, ROVANIEMI, SAVON];
    const before = await Promise.all(others.map(competition));
    clock.set(new Date("2028-01-01T05:00:00+02:00"));
    assert.equal((await run()).changed, 7);
    for (const competitionId of [LAHTI, TAMPERE, POHJOISEN, SM, VANTAA, AURAJOKI, PORVOO])
      assert.equal(await statusOf(competitionId), "completed");
    assert.deepEqual(await Promise.all(others.map(competition)), before);
    assert.equal((await completions()).length, 7);
  });

  it("a competition with no manager is completed, and nobody is told", async () => {
    // Other staff roles don't count.
    await query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role)
       VALUES ($1, $2, $3, 'competition_responsible')`,
      [id(4977), LEENA, TAMPERE],
    );
    await run();
    assert.equal(await statusOf(TAMPERE), "completed");
    assert.deepEqual(
      (await recorded()).map((message) => message.records["competitionId"]),
      [[LAHTI]],
    );
  });

  it("running twice completes and tells once, and a missed night is caught up", async () => {
    clock.set(new Date("2027-01-15T05:00:00+02:00"));
    assert.equal((await run()).changed, 2);
    const [messages, entries] = [await recorded(), await completions()];
    assert.deepEqual([messages.length, entries.length], [1, 2]);
    assert.equal((await run()).changed, 0);
    assert.deepEqual([await recorded(), await completions()], [messages, entries]);
  });

  it("two runs at once complete and tell once", async () => {
    clock.set(LAHTI_DUE);
    const { transactions, reached } = runnerWith(/FOR UPDATE/, run);
    const late = await run(transactions);
    assert.ok(reached());
    assert.deepEqual([late.ok, late.changed, late.skipped], [true, 0, 1]);
    assert.equal((await completions()).length, 1);
    assert.equal((await recorded()).length, 1);
  });

  it("completed by hand meanwhile: the job changes nothing and tells nobody", async () => {
    clock.set(LAHTI_DUE);
    const { transactions, reached } = runnerWith(/FOR UPDATE/, async () => {
      const saved = await completeByHand(LAHTI, { at: LAHTI_DUE });
      assert.equal(saved.outcome, "ok");
    });
    const result = await run(transactions);
    assert.ok(reached());
    assert.deepEqual([result.ok, result.changed, result.skipped], [true, 0, 1]);
    assert.equal((await competition(LAHTI)).by, LEENA);
    assert.deepEqual(
      (await completions()).map((entry) => entry["actor"]),
      [LEENA],
    );
    assert.deepEqual(await recorded(), []);
  });

  it("completed by the job first: completing by hand changes nothing", async () => {
    clock.set(LAHTI_DUE);
    const { transactions, reached } = runnerWith(/UPDATE competitions/, run);
    const late = await completeByHand(LAHTI, { at: LAHTI_DUE, transactions });
    assert.ok(reached());
    // The job's change is a new version, so the manager must read the competition again.
    assert.equal(late.outcome, "version_mismatch");
    assert.equal((await competition(LAHTI)).by, null);
    assert.deepEqual(
      (await completions()).map((entry) => entry["actor"]),
      [null],
    );
  });

  it("one that can't be saved is left for the next run, and the others are completed", async () => {
    await query(
      `ALTER TABLE audit_entries ADD CONSTRAINT test_refuse CHECK (entity_id <> '${LAHTI}') NOT VALID`,
    );
    try {
      const result = await run();
      assert.deepEqual([result.ok, result.changed, result.failed], [false, 1, 1]);
    } finally {
      await query("ALTER TABLE audit_entries DROP CONSTRAINT test_refuse");
    }
    assert.deepEqual([await statusOf(LAHTI), await statusOf(TAMPERE)], ["published", "completed"]);
    assert.deepEqual(await recorded(), []);
  });

  for (const lost of [false, true]) {
    it(`BR-NTF-009: a manager who has ${lost ? "lost the role gets nothing" : "the role gets the message"}`, async () => {
      clock.set(LAHTI_DUE);
      await run(undefined, outboxDelivery({ clock, siteUrl }));
      if (lost)
        await query("UPDATE competition_staff SET removed_at = $2 WHERE account_id = $1", [
          LEENA,
          clock.now(),
        ]);
      const emails: Email[] = [];
      await createSender({
        clock,
        transactions: createTransactionRunner(db.pool()),
        siteUrl,
        log: createLogger({ sink: () => undefined }),
        email: {
          send: (email) => {
            emails.push(email);
            return Promise.resolve(null);
          },
        },
      }).sendDue();
      assert.deepEqual(
        emails.map(({ to, subject }) => [to, subject]),
        lost
          ? []
          : [[leenaEmail, "Kilpailu on merkitty päättyneeksi: Lahden Marraskuun Judo 2026"]],
      );
      if (!lost) assert.match(emails[0]?.text ?? "", /päättyi 22\.11\.2026/);
      assert.deepEqual(await query("SELECT status FROM outbound_messages"), [
        { status: lost ? "dropped" : "sent" },
      ]);
    });
  }

  it("AC-DEV-006: pnpm job complete-competitions completes one that ended 8 days ago", async () => {
    // Lahti ends on 22.11.2026.
    const result = spawnSync(
      process.execPath,
      [join(root, "apps/api/bin/job.ts"), "complete-competitions"],
      {
        env: {
          PATH: process.env["PATH"] ?? "",
          JUDOKISA_ENV: "local",
          JUDOKISA_CLOCK: "2026-11-30T10:00:00+02:00",
          ...db.env(),
        },
        encoding: "utf8",
        timeout: 20_000,
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await statusOf(LAHTI), "completed");
  });
});
