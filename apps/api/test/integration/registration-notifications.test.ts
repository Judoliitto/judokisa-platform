// Who is told about entries (BR-REG-025), on a real database. The operations that raise these
// events are not built yet, so the entries are inserted directly. The acceptance criteria stay
// open until delivery works (#212).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type Tx,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import type { NotificationEvent } from "../../src/notifications/events.ts";
import { renderMessage } from "../../src/notifications/render.ts";
import { noticesAfter, recordsByRecipient } from "../notices.ts";
import { setDelegationStatus } from "../delegation-rows.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const now = "2026-11-22T10:00:00+02:00";
const clock = testClock(new Date(now));

const id = (tail: string) => `0193a5c0-0000-7000-8000-00000000${tail}`;
const tampere = id("0202");
const [p11, t15] = ["0193a5c0-0000-7000-8000-000000040206", "0193a5c0-0000-7000-8000-000000040210"];
// Sample people (sample-data.md §1, §3, §8): accounts, then persons.
const [sanna, iidaAccount, mikko, ainoAccount] = [id("4100"), id("4102"), id("4103"), id("4104")];
const [leena, kaisa, heidi] = [id("4106"), id("4108"), id("4110")];
const [katja, nina, riku] = [id("4115"), id("4116"), id("4133")];
const [eetu, iida, aino, onni] = [id("4001"), id("4002"), id("4004"), id("4017")];
const [elias, lauri, saga] = [id("4020"), id("4024"), id("4030")];
// Entries this file adds, in the order of their IDs.
const [first, second] = [id("4901"), id("4902")];

const add = async (
  tx: Tx,
  entryId: string,
  personId: string,
  by: string,
  via: string,
  { status = "registered", contact = null as string | null } = {},
) => {
  await tx.query(
    `INSERT INTO entries (id, competition_id, category_id, weight_class, status, contact_email,
       registered_by_account_id, registered_via, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $9, $6, $7, $8, $8)`,
    [
      entryId,
      tampere,
      personId === iida ? t15 : p11,
      personId === iida ? "-44" : "-30",
      status,
      by,
      via,
      clock.now(),
      contact,
    ],
  );
  await participant(tx, entryId, personId, 1);
};
const participant = (tx: Tx, entryId: string, personId: string, position: number) =>
  tx.query(
    `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $5)`,
    [id(`${String(position)}${entryId.slice(-3)}`), entryId, personId, position, clock.now()],
  );

const told = async (event: NotificationEvent, change: (tx: Tx) => Promise<unknown>) =>
  recordsByRecipient(await noticesAfter(db.pool(), clock, event, change), (records) => records);

const created = (...entries: string[]) => ({ id: "entriesChanged", created: entries }) as const;
const changed = (...entries: string[]) => ({ id: "entriesChanged", changed: entries }) as const;

describe("registration notifications", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
  });
  beforeEach(() => {
    clock.set(new Date(now));
  });

  const siblings = async (tx: Tx) => {
    await add(tx, first, eetu, sanna, "guardian", { contact: "sanna.lehtinen@example.com" });
    await add(tx, second, iida, sanna, "guardian", {
      status: "waitlisted",
      contact: "iida.lehtinen@example.com",
    });
  };

  it("AC-REG-021: the registrant gets one message for the batch, a minor one of their own entry", async () => {
    const messages = await noticesAfter(db.pool(), clock, created(first, second), siblings);
    assert.deepEqual(
      recordsByRecipient(messages, (records) => records),
      {
        [`account:${sanna}`]: { createdEntryId: [first, second] },
        [`account:${iidaAccount}`]: { createdEntryId: [second] },
      },
    );
    assert.equal(messages.length, 2);
    // Identifiers only (hard rule 2).
    assert.doesNotMatch(JSON.stringify(messages), /@|Sanna|Lehtinen/i);
  });

  it("AC-REG-021: a mixed batch is one message that keeps the lists apart", async () => {
    const event = { id: "entriesChanged", changed: [first], withdrawn: [second] } as const;
    assert.deepEqual((await told(event, siblings))[`account:${sanna}`], {
      changedEntryId: [first],
      withdrawnEntryId: [second],
    });
  });

  it("AC-REG-021: a Club Representative gets one summary, a guardian only their child", async () => {
    assert.deepEqual(
      await told(created(first, second), async (tx) => {
        await add(tx, first, onni, mikko, "club_representative");
        await add(tx, second, elias, mikko, "club_representative");
      }),
      {
        [`account:${mikko}`]: { createdEntryId: [first, second] },
        [`account:${katja}`]: { createdEntryId: [second] },
      },
    );
  });

  it("AC-REG-021: a Club Representative blocked for a minor gets nothing about them", async () => {
    const entries = async (tx: Tx) => {
      await add(tx, first, onni, mikko, "club_representative");
      await add(tx, second, saga, mikko, "club_representative");
    };
    assert.deepEqual(await told(changed(first, second), entries), {
      [`account:${mikko}`]: { changedEntryId: [first] },
      [`account:${nina}`]: { changedEntryId: [second] },
    });
    const unblocked = await told(changed(first, second), async (tx) => {
      await entries(tx);
      await tx.query("DELETE FROM person_club_blocks WHERE person_id = $1", [saga]);
    });
    assert.deepEqual(unblocked[`account:${mikko}`], { changedEntryId: [first, second] });
  });

  it("AC-REG-021: from the 18th birthday, Finnish time, a former guardian gets nothing", async () => {
    // Iida was born 2.8.2012: the evening before, then midnight in Finland.
    clock.set(new Date("2030-08-01T20:59:00Z"));
    const own = { [`account:${iidaAccount}`]: { changedEntryId: [second] } };
    const event = changed(second);
    assert.deepEqual(await told(event, siblings), {
      ...own,
      [`account:${sanna}`]: { changedEntryId: [second] },
    });
    clock.set(new Date("2030-08-01T21:00:00Z"));
    // Although Sanna made the entry.
    assert.deepEqual(await told(event, siblings), own);
  });

  it("AC-REG-021: at an unknown date of birth the guardian is told", async () => {
    clock.set(new Date("2036-01-01T10:00:00Z"));
    const messages = await told(changed(second), async (tx) => {
      await siblings(tx);
      await tx.query("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [iida]);
    });
    assert.deepEqual(Object.keys(messages).sort(), [`account:${sanna}`, `account:${iidaAccount}`]);
  });

  it("AC-REG-021: a guardian link that is not active and a disabled account give nothing", async () => {
    for (const status of ["requested", "rejected", "revoked", "expired"] as const) {
      const messages = await told(changed(second), async (tx) => {
        await siblings(tx);
        await setDelegationStatus(tx, iida, status);
      });
      assert.deepEqual(Object.keys(messages), [`account:${iidaAccount}`], status);
    }
    const disabled = await told(changed(second), async (tx) => {
      await siblings(tx);
      await tx.query("UPDATE accounts SET status = 'deactivated' WHERE id = ANY($1::uuid[])", [
        [sanna, iidaAccount],
      ]);
    });
    // The address on the entry is still used, as stored.
    assert.deepEqual(disabled, { [`entry_contact:${second}`]: { changedEntryId: [second] } });
  });

  it("AC-REG-021: a contact without an account is told of the entries with that address", async () => {
    const messages = await noticesAfter(db.pool(), clock, created(first, second), async (tx) => {
      // One parent's address, written differently.
      await add(tx, first, onni, mikko, "club_representative", { contact: "koti@example.com" });
      await add(tx, second, elias, mikko, "club_representative", { contact: "Koti@Example.com" });
    });
    assert.deepEqual(
      recordsByRecipient(messages, (records) => records),
      {
        [`account:${mikko}`]: { createdEntryId: [first, second] },
        [`account:${katja}`]: { createdEntryId: [second] },
        [`entry_contact:${first}`]: { createdEntryId: [first, second] },
      },
    );
    assert.doesNotMatch(JSON.stringify(messages), /@|koti/i);
  });

  it("AC-REG-021: a contact with a recipient account's address is that account, for all its entries", async () => {
    // Mikko's own address, also on an entry that he did not make.
    const messages = await noticesAfter(db.pool(), clock, created(first, second), async (tx) => {
      const contact = "Mikko.Rantanen@example.com";
      await add(tx, first, onni, mikko, "club_representative", { contact });
      await add(tx, second, aino, ainoAccount, "self", { contact });
    });
    assert.equal(messages.length, 2);
    assert.deepEqual(
      recordsByRecipient(messages, (records) => records),
      {
        [`account:${mikko}`]: { createdEntryId: [first, second] },
        [`account:${ainoAccount}`]: { createdEntryId: [second] },
      },
    );
  });

  it("AC-REG-021: after the 18th birthday the stored address is used, the guardian link is not", async () => {
    clock.set(new Date("2030-08-01T21:00:00Z"));
    const contact = "sanna.lehtinen@example.com";
    assert.deepEqual(
      await told(changed(second), (tx) => add(tx, second, iida, sanna, "guardian", { contact })),
      {
        [`account:${iidaAccount}`]: { changedEntryId: [second] },
        [`entry_contact:${second}`]: { changedEntryId: [second] },
      },
    );
  });

  it("AC-REG-021: the registrant must still be able to register every participant", async () => {
    const pair = async (tx: Tx) => {
      await add(tx, first, lauri, mikko, "club_representative");
      await participant(tx, first, aino, 2);
    };
    assert.deepEqual(await told(changed(first), pair), {
      [`account:${ainoAccount}`]: { changedEntryId: [first] },
    });
  });

  it("AC-REG-021: staff who registered someone are told while they have the role", async () => {
    const byLeena = async (tx: Tx) => {
      await add(tx, first, lauri, leena, "staff");
      await staff(tx, "4951", leena, "competition_manager");
    };
    assert.deepEqual(Object.keys(await told(changed(first), byLeena)), [`account:${leena}`]);
    const removed = await told(changed(first), async (tx) => {
      await byLeena(tx);
      await tx.query("UPDATE competition_staff SET removed_at = $1 WHERE id = $2", [
        clock.now(),
        id("4951"),
      ]);
    });
    assert.deepEqual(removed, {});
    const byAdministrator = await told(changed(first), (tx) =>
      add(tx, first, lauri, kaisa, "staff"),
    );
    assert.deepEqual(Object.keys(byAdministrator), [`account:${kaisa}`]);
  });

  it("AC-REG-022: the registrant side of a promoted entry is told", async () => {
    // Pohjoisen Judokisat 2027: Riku is first on the waiting list, Iida third.
    const [rikuEntry, iidaEntry] = [id("4720"), id("4722")];
    const promote = (tx: Tx) =>
      tx.query("UPDATE entries SET status = 'registered' WHERE id = ANY($1::uuid[])", [
        [rikuEntry, iidaEntry],
      ]);
    assert.deepEqual(await told({ id: "entriesPromoted", entryIds: [rikuEntry] }, promote), {
      [`account:${riku}`]: { entryId: [rikuEntry] },
    });
    // Several places at once, when the capacity is raised.
    assert.deepEqual(
      await told({ id: "entriesPromoted", entryIds: [rikuEntry, iidaEntry] }, promote),
      {
        [`account:${riku}`]: { entryId: [rikuEntry] },
        [`account:${sanna}`]: { entryId: [iidaEntry] },
        [`account:${iidaAccount}`]: { entryId: [iidaEntry] },
      },
    );
    // A contact without an account.
    const contact = await told({ id: "entriesPromoted", entryIds: [rikuEntry] }, async (tx) => {
      await promote(tx);
      await tx.query("UPDATE entries SET contact_email = 'koti@example.com' WHERE id = $1", [
        rikuEntry,
      ]);
    });
    assert.deepEqual(contact, {
      [`account:${riku}`]: { entryId: [rikuEntry] },
      [`entry_contact:${rikuEntry}`]: { entryId: [rikuEntry] },
    });
  });

  const staff = (tx: Tx, tail: string, account: string, role: string, removedAt?: Date) =>
    tx.query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role, removed_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [id(tail), account, tampere, role, removedAt ?? null],
    );

  it("AC-REG-023: only the competition's current Competition Managers are told", async () => {
    clock.set(new Date("2026-12-03T12:00:00+02:00"));
    const event = { id: "entriesWithdrawnLate", entryIds: [first] } as const;
    const withdrawn = async (tx: Tx) => {
      await add(tx, first, eetu, sanna, "guardian", {
        status: "withdrawn",
        contact: "sanna.lehtinen@example.com",
      });
      await staff(tx, "4951", leena, "competition_manager");
      await staff(tx, "4952", heidi, "competition_responsible");
      await staff(tx, "4953", kaisa, "competition_manager", clock.now());
    };
    assert.deepEqual(await told(event, withdrawn), {
      [`account:${leena}`]: { entryId: [first] },
    });
    const disabled = await told(event, async (tx) => {
      await withdrawn(tx);
      await tx.query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [leena]);
    });
    assert.deepEqual(disabled, {});
  });

  it("BR-REG-025: staff who registered somebody are told while they still have a role that registers", async () => {
    const madeBy = (role: string, removedAt?: Date) => async (tx: Tx) => {
      await add(tx, first, lauri, heidi, "staff");
      await staff(tx, "4954", heidi, role, removedAt);
    };
    for (const role of ["competition_manager", "competition_responsible"]) {
      assert.deepEqual(Object.keys(await told(changed(first), madeBy(role))), [`account:${heidi}`]);
      assert.deepEqual(await told(changed(first), madeBy(role, clock.now())), {});
    }
    assert.deepEqual(await told(changed(first), madeBy("video_operator")), {});
  });

  it("AC-NTF-005: a registration message renders from its records", async () => {
    await assert.rejects(
      createTransactionRunner(db.pool()).write("test.render", async (tx) => {
        await siblings(tx);
        const text = await renderMessage(
          tx,
          { id: "entriesChanged", created: [first, second] },
          {
            notificationId: "entriesChanged",
            recipient: { kind: "account", accountId: sanna },
            language: "fi",
            records: { createdEntryId: [first, second] },
          },
        );
        assert.equal(text.subject, "Ilmoittautumiset: Tampereen Talvijudo 2026");
        assert.equal(
          text.text,
          "Kilpailu Tampereen Talvijudo 2026 (12.12.2026)\n\nUudet ilmoittautumiset:\n- Eetu Lehtinen, P11 U11 pojat, −30 kg: ilmoitettu\n- Iida Lehtinen, T15 U15 tytöt, −44 kg: jonossa",
        );
        throw new Error("roll back the test");
      }),
      /roll back the test/,
    );
  });
});
