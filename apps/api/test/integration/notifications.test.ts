// Who is told and what survives a transaction, on a real database with a recording delivery
// adapter that stores through `tx`, as the outbox does. The outbox itself is in outbox.test.ts.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { removeGeneratedEntries, throwAwayDatabase } from "@judokisa/db/testing";
import type { NotificationDelivery } from "../../src/notifications/delivery.ts";
import type { NotificationMessage } from "../../src/notifications/message.ts";
import { renderMessage } from "../../src/notifications/render.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { noticesAfter, recordsByRecipient } from "../notices.ts";
import { setDelegationStatus } from "../delegation-rows.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const id = (tail: string) => `0193a5c0-0000-7000-8000-00000000${tail}`;
const competition = id("0203");
// Sample people (sample-data.md §1, §4).
const sanna = id("4100");
const leena = id("4106"); // Competition Manager of the competition.
const iidaAccount = id("4102");
const ainoAccount = id("4104");
const jari = id("4105"); // Made a Club Representative of Aino's club here.
const jariClub = "0193a5c0-0000-7000-8000-000000001131";
const [eetu, iida, aino] = [id("4001"), id("4002"), id("4004")];
const [mikko, petri] = [id("4003"), id("4007")];
// Entries this file adds, in the order of their IDs.
const [eetuEntry, iidaEntry, ainoEntry] = [id("4901"), id("4902"), id("4903")];
const [mikkoEntry, petriEntry, withdrawnEntry] = [id("4904"), id("4905"), id("4906")];

const recording: NotificationDelivery = {
  enqueue: async (tx, _event, messages) => {
    for (const message of messages) {
      await tx.query("INSERT INTO recorded_messages (message) VALUES ($1)", [
        JSON.stringify(message),
      ]);
    }
  },
};
const event = { id: "competitionCancelled", competitionId: competition } as const;

const recorded = async () =>
  (await db.pool().query<{ message: string }>("SELECT message FROM recorded_messages")).rows.map(
    (row) => JSON.parse(row.message) as NotificationMessage<"competitionCancelled">,
  );

/** Each message as "kind:recipient" → its entry IDs. */
const summary = (messages: readonly NotificationMessage[]) =>
  recordsByRecipient(messages, (records) => records["entryId"] ?? []);

/** Who is told of the cancellation after a change that is then rolled back. */
const toldAfter = async (sql: string, values: unknown[]) =>
  summary(await noticesAfter(db.pool(), clock, event, (tx) => tx.query(sql, values)));

async function notifyOnce() {
  await db.pool().query("DELETE FROM recorded_messages");
  const notifications = createNotifications({ clock, delivery: recording });
  await createTransactionRunner(db.pool()).write("test.notify", (tx) =>
    notifications.notify(tx, event),
  );
  return recorded();
}

describe("notification service", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    // The recipients here are exactly the entries below and the named sample entries.
    await removeGeneratedEntries(db.pool());
    await db.pool().query("CREATE TABLE recorded_messages (message text NOT NULL)");
    await db.pool().query(
      `UPDATE competitions SET status = 'cancelled', cancellation_reason_fi = $2,
         cancellation_reason_en = $3 WHERE id = $1`,
      [competition, "Kilpailupaikka ei ole käytettävissä.", "The venue is not available."],
    );
    const entry = async (
      entryId: string,
      personId: string,
      contact: string,
      { by = sanna, via = "self", status = "registered" } = {},
    ) => {
      await db.pool().query(
        `INSERT INTO entries (id, competition_id, category_id, status, contact_email,
           registered_by_account_id, registered_via, created_at, updated_at)
         SELECT $1, $2, id, $3, $4, $5, $6, $7, $7 FROM categories
          WHERE competition_id = $2 ORDER BY id LIMIT 1`,
        [entryId, competition, status, contact, by, via, clock.now()],
      );
      await db.pool().query(
        `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
         VALUES ($1, $1, $2, 1, $3, $3)`,
        [entryId, personId, clock.now()],
      );
    };
    await entry(eetuEntry, eetu, "sanna.lehtinen@example.com", { via: "guardian" });
    await entry(iidaEntry, iida, "iida.lehtinen@example.com", { via: "guardian" });
    await entry(ainoEntry, aino, "aino.koskinen@example.com", {
      by: jari,
      via: "club_representative",
      status: "waitlisted",
    });
    // Two adults with one address, written differently.
    await entry(mikkoEntry, mikko, "seura@example.com");
    await entry(petriEntry, petri, "Seura@Example.com");
    await entry(withdrawnEntry, mikko, "mikko.rantanen@example.com", { status: "withdrawn" });
    await db
      .pool()
      .query(
        "UPDATE club_memberships SET representative = true WHERE person_id = $1 AND club_id = $2",
        [id("4005"), jariClub],
      );
    await db.pool().query(
      `INSERT INTO club_memberships (id, person_id, club_id, representative, status)
       VALUES ($1, $2, $3, false, 'confirmed')`,
      [id("4961"), aino, jariClub],
    );
    // A second role for the manager, and a removed role.
    await db.pool().query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role, removed_at)
       VALUES ($1, $2, $3, 'competition_responsible', NULL),
              ($4, $5, $3, 'competition_responsible', $6)`,
      [id("4951"), leena, competition, id("4952"), id("4109"), clock.now()],
    );
  });

  const expected = {
    // Guardian of both children, and Eetu's contact address is Sanna's own.
    [`account:${sanna}`]: [eetuEntry, iidaEntry],
    // A minor with a login is told too; the contact address is their own.
    [`account:${iidaAccount}`]: [iidaEntry],
    // The Club Representative who registered a minor; Aino's guardian link is only pending.
    [`account:${jari}`]: [ainoEntry],
    [`account:${ainoAccount}`]: [ainoEntry],
    [`entry_contact:${mikkoEntry}`]: [mikkoEntry, petriEntry],
    // Two roles, one message. A removed role gets none, nor does a withdrawn entry.
    [`account:${leena}`]: [],
  };

  it("AC-NTF-001: NTF-CMP-001 reaches entry contacts, minors, their guardians and staff, once each", async () => {
    const messages = await notifyOnce();
    assert.equal(messages.length, Object.keys(expected).length);
    assert.deepEqual(summary(messages), expected);
    for (const message of messages) {
      assert.deepEqual(message.records["competitionId"], [competition]);
      assert.equal(message.language, "fi");
    }
    assert.doesNotMatch(JSON.stringify(messages), /@|Sanna|Lehtinen|Koskinen/i);
  });

  it("AC-NTF-001: from the 18th birthday, Finnish time, the guardian is no longer told", async () => {
    try {
      // Iida was born 2.8.2012: the evening before, then midnight in Finland.
      clock.set(new Date("2030-08-01T20:59:00Z"));
      assert.deepEqual(summary(await notifyOnce())[`account:${sanna}`], [eetuEntry, iidaEntry]);
      clock.set(new Date("2030-08-01T21:00:00Z"));
      const adult = summary(await notifyOnce());
      assert.deepEqual(adult[`account:${sanna}`], [eetuEntry]);
      // Now only the contact on her entry.
      assert.deepEqual(adult[`entry_contact:${iidaEntry}`], [iidaEntry]);
    } finally {
      clock.set(new Date("2026-11-22T10:00:00+02:00"));
    }
  });

  it("AC-NTF-001: at an unknown date of birth the guardian is told", async () => {
    clock.set(new Date("2030-08-01T21:00:00Z"));
    try {
      const told = await toldAfter("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [iida]);
      assert.deepEqual(told[`account:${sanna}`], [eetuEntry, iidaEntry]);
      assert.deepEqual(told[`account:${iidaAccount}`], [iidaEntry]);
    } finally {
      clock.set(new Date("2026-11-22T10:00:00+02:00"));
    }
  });

  it("AC-NTF-001: a disabled account is not told", async () => {
    // The minor, the guardian, the Club Representative and the manager.
    for (const account of [iidaAccount, sanna, jari, leena]) {
      const told = await toldAfter("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [
        account,
      ]);
      assert.equal(told[`account:${account}`], undefined, account);
    }
  });

  it("AC-NTF-001: only an active guardian link counts", async () => {
    for (const status of ["requested", "rejected", "revoked", "expired"] as const) {
      const told = summary(
        await noticesAfter(db.pool(), clock, event, (tx) => setDelegationStatus(tx, iida, status)),
      );
      assert.deepEqual(told[`account:${sanna}`], [eetuEntry], status);
    }
  });

  it("AC-NTF-001: a Club Representative is told only while they represent the minor", async () => {
    const ainoMember = id("4961");
    const jariPerson = id("4005");
    const changes: [string, string, unknown[]][] = [
      [
        "the minor has left the club",
        "UPDATE club_memberships SET status = 'ended' WHERE id = $1",
        [ainoMember],
      ],
      [
        "no longer a representative",
        "UPDATE club_memberships SET representative = false WHERE person_id = $1",
        [jariPerson],
      ],
      [
        "the representative has left the club",
        "UPDATE club_memberships SET status = 'ended' WHERE person_id = $1",
        [jariPerson],
      ],
      [
        "the club is blocked",
        `INSERT INTO person_club_blocks
           (id, person_id, club_id, blocked_by_account_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5)`,
        [id("4971"), aino, jariClub, ainoAccount, clock.now()],
      ],
      [
        "the competitor is 18 today",
        "UPDATE persons SET date_of_birth = '2008-11-22' WHERE id = $1",
        [aino],
      ],
    ];
    for (const [why, sql, values] of changes) {
      assert.equal((await toldAfter(sql, values))[`account:${jari}`], undefined, why);
    }
    // The day before the 18th birthday.
    const told = await toldAfter("UPDATE persons SET date_of_birth = '2008-11-23' WHERE id = $1", [
      aino,
    ]);
    assert.deepEqual(told[`account:${jari}`], [ainoEntry]);
  });

  it("AC-NTF-003: a retried transaction stores each message once", async () => {
    await db.pool().query("DELETE FROM recorded_messages");
    let calls = 0;
    const notifications = createNotifications({
      clock,
      delivery: {
        enqueue: (tx, event, messages) => {
          calls += 1;
          return recording.enqueue(tx, event, messages);
        },
      },
    });
    const runner = createTransactionRunner(db.pool(), { forcedConflicts: ["test.notify"] });
    await runner.write("test.notify", (tx) => notifications.notify(tx, event));
    assert.equal(calls, 2);
    const messages = await recorded();
    assert.equal(messages.length, Object.keys(expected).length);
    assert.deepEqual(summary(messages), expected);
  });

  it("AC-NTF-003: a rolled-back change leaves nothing to send", async () => {
    await db.pool().query("DELETE FROM recorded_messages");
    const notifications = createNotifications({ clock, delivery: recording });
    await assert.rejects(
      createTransactionRunner(db.pool()).write("test.notify", async (tx) => {
        await notifications.notify(tx, event);
        throw new Error("test failure");
      }),
      /test failure/,
    );
    assert.deepEqual(await recorded(), []);
  });

  it("AC-NTF-005: a recorded message renders from its records", async () => {
    const [message] = await notifyOnce();
    assert.ok(message);
    const text = await createTransactionRunner(db.pool()).write("test.render", (tx) =>
      renderMessage(tx, event, message),
    );
    assert.match(text.subject, /^Kilpailu on peruttu: ./);
    assert.match(text.text, /Syy: Kilpailupaikka ei ole käytettävissä\./);
  });
});
