import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { before, beforeEach, describe, it, type TestContext } from "node:test";
import type { AccountPrincipal } from "@judokisa/authz";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type RetryInfo,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { listStaff } from "../../src/competitions/staff-repository.ts";
import { addStaff, removeStaff, setPrimaryContact } from "../../src/competitions/staff.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";
const HEIDI = "0193a5c0-0000-7000-8000-000000004110";
const kaisa: AccountPrincipal = {
  kind: "account",
  accountId: "0193a5c0-0000-7000-8000-000000004108",
  personId: "0193a5c0-0000-7000-8000-000000004008",
  age: 50,
  federationRoles: ["administrator"],
  competitionRoles: [],
  clubRoles: [],
  referee: false,
};

/**
 * Runs two staff changes at the same moment: both have read the database, each on its own
 * connection, before either writes. Collects the retries.
 */
function race(t: TestContext) {
  const retries: RetryInfo[] = [];
  const transactions = createTransactionRunner(db.pool(), {
    onRetry: (info) => retries.push(info),
  });
  const ready = Promise.withResolvers<undefined>();
  t.signal.addEventListener(
    "abort",
    () => {
      ready.resolve(undefined);
    },
    { once: true },
  );
  let started = 0;
  const racing: TransactionRunner = {
    write(name, change) {
      return transactions.write(name, async (tx) => {
        // Establish both REPEATABLE READ snapshots on separate connections before either writes.
        if (started < 2) {
          await tx.query("SELECT id FROM competitions WHERE id = $1", [ESPOO]);
          if (++started === 2) ready.resolve(undefined);
          await ready.promise;
        }
        return change(tx);
      });
    },
  };
  return { racing, retries };
}

async function competitionVersion() {
  const { rows } = await db
    .pool()
    .query<{ updated_at: Date }>("SELECT updated_at FROM competitions WHERE id = $1", [ESPOO]);
  return rows[0]?.updated_at;
}

/** What the audit trail says about the action on the record, before and after. */
async function audited(entityId: string, action: string) {
  const { rows } = await db.pool().query<{
    before: string;
    after: string;
  }>("SELECT before, after FROM audit_entries WHERE entity_id = $1 AND action = $2", [entityId, action]);
  return new Set(rows.map((row): unknown[] => [JSON.parse(row.before), JSON.parse(row.after)]));
}

const primaryContacts = async () =>
  (await listStaff(db.pool(), ESPOO)).filter((row) => row.isPrimaryContact).map(({ id }) => id);

describe("AC-CMP-017: two changes to a competition's staff at the same moment", () => {
  let leena = "";
  let heidi = "";

  before(async () => {
    const setup = createTransactionRunner(db.pool());
    await migrate(setup, clock, join(root, "packages/db/migrations"));
    await seed(setup, join(root, "packages/db/seed"), await readSeedSources(root));
    leena = (await primaryContacts())[0] ?? "";
    assert.ok(leena);
    const added = await addStaff(
      setup,
      clock,
      kaisa,
      ESPOO,
      { accountId: HEIDI, role: "competition_manager" },
      randomUUID(),
    );
    assert.equal(added.outcome, "created");
    heidi = added.member.id;
  });

  // With no previous primary to clear, two choices target disjoint staff rows. Only the shared
  // competition write can make one transaction retry.
  beforeEach(async () => {
    await db
      .pool()
      .query("UPDATE competition_staff SET is_primary_contact = false WHERE competition_id = $1", [
        ESPOO,
      ]);
    await db
      .pool()
      .query("DELETE FROM audit_entries WHERE action = 'competition_primary_contact_set'");
  });

  it("leaves one primary contact and a consistent audit trail", { timeout: 10000 }, async (t) => {
    const targets = [leena, heidi];
    const originalVersion = await competitionVersion();
    const { racing, retries } = race(t);
    const results = await Promise.all(
      targets.map((id) => setPrimaryContact(racing, clock, kaisa, id)),
    );
    for (const result of results) assert.deepEqual(result, { outcome: "ok", competitionId: ESPOO });

    const primary = await primaryContacts();
    assert.equal(primary.length, 1);
    const last = primary[0];
    assert.ok(last && targets.includes(last));
    assert.deepEqual(await competitionVersion(), originalVersion);
    assert.deepEqual(retries, [
      { name: "competition_staff.primary_contact", attempt: 1, code: "40001", forced: false },
    ]);

    // Either writer can win. The retried writer must observe the first committed choice.
    const first = targets.find((id) => id !== last);
    assert.deepEqual(
      await audited(ESPOO, "competition_primary_contact_set"),
      new Set([
        [{ primaryContactStaffId: null }, { primaryContactStaffId: first }],
        [{ primaryContactStaffId: first }, { primaryContactStaffId: last }],
      ]),
    );
  });

  it("never leaves a removed member as the primary contact", { timeout: 10000 }, async (t) => {
    const originalVersion = await competitionVersion();
    const { racing, retries } = race(t);
    const [chosen, removed] = await Promise.all([
      setPrimaryContact(racing, clock, kaisa, heidi),
      removeStaff(racing, clock, kaisa, heidi),
    ]);

    // Either can win, but the removal always happens and always clears the choice.
    assert.deepEqual(removed, { outcome: "removed" });
    assert.ok(!(await listStaff(db.pool(), ESPOO)).some(({ id }) => id === heidi));
    const { rows } = await db.pool().query<{
      primary: boolean;
    }>("SELECT is_primary_contact AS primary FROM competition_staff WHERE id = $1", [heidi]);
    assert.deepEqual(rows, [{ primary: false }]);
    assert.deepEqual(await competitionVersion(), originalVersion);
    assert.equal(retries.length, 1);
    assert.equal(retries[0]?.code, "40001");
    assert.equal(retries[0].forced, false);

    // The audit trail tells which came first.
    const choiceFirst = retries[0].name === "competition_staff.remove";
    assert.equal(chosen.outcome, choiceFirst ? "ok" : "not_a_manager");
    assert.deepEqual(
      await audited(ESPOO, "competition_primary_contact_set"),
      new Set(
        choiceFirst ? [[{ primaryContactStaffId: null }, { primaryContactStaffId: heidi }]] : [],
      ),
    );
    const removals = [...(await audited(heidi, "competition_staff_removed"))] as [
      { isPrimaryContact: boolean },
      unknown,
    ][];
    assert.deepEqual(
      removals.map(([from]) => from.isPrimaryContact),
      [choiceFirst],
    );
  });
});
