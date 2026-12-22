import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { it } from "node:test";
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
import { addStaff, setPrimaryContact } from "../../src/competitions/staff.ts";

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

it(
  "AC-CMP-017: competing primary contact changes leave one primary and a consistent audit trail",
  { timeout: 10000 },
  async (t) => {
    const pool = db.pool();
    const setup = createTransactionRunner(pool);
    await migrate(setup, clock, join(root, "packages/db/migrations"));
    await seed(setup, join(root, "packages/db/seed"), await readSeedSources(root));

    // With no previous primary to clear, the two writes target disjoint staff rows.
    // Only the shared competition write can make one transaction retry.
    const {
      rows: [leena],
    } = await pool.query<{ id: string }>(
      `UPDATE competition_staff SET is_primary_contact = false
        WHERE competition_id = $1 AND is_primary_contact = true RETURNING id`,
      [ESPOO],
    );
    assert.ok(leena);
    const heidi = await addStaff(
      setup,
      clock,
      kaisa,
      ESPOO,
      { accountId: HEIDI, role: "competition_manager" },
      randomUUID(),
    );
    assert.equal(heidi.outcome, "created");
    const targets = [leena.id, heidi.member.id];

    async function competitionVersion() {
      const { rows } = await pool.query<{ updated_at: Date }>(
        "SELECT updated_at FROM competitions WHERE id = $1",
        [ESPOO],
      );
      return rows[0]?.updated_at;
    }
    const originalVersion = await competitionVersion();
    const retries: RetryInfo[] = [];
    const transactions = createTransactionRunner(pool, { onRetry: (info) => retries.push(info) });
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
    const results = await Promise.all(
      targets.map((id) => setPrimaryContact(racing, clock, kaisa, id)),
    );
    for (const result of results) assert.deepEqual(result, { outcome: "ok", competitionId: ESPOO });

    const primary = (await listStaff(pool, ESPOO)).filter((row) => row.isPrimaryContact);
    assert.equal(primary.length, 1);
    const last = primary[0]?.id;
    assert.ok(last && targets.includes(last));
    assert.deepEqual(await competitionVersion(), originalVersion);
    assert.deepEqual(retries, [
      { name: "competition_staff.primary_contact", attempt: 1, code: "40001", forced: false },
    ]);

    // Either writer can win. The retried writer must observe the first committed choice.
    const first = targets.find((id) => id !== last);
    const { rows } = await pool.query<{ before: string; after: string }>(
      `SELECT before, after FROM audit_entries
        WHERE entity_id = $1 AND action = 'competition_primary_contact_set'`,
      [ESPOO],
    );
    assert.equal(rows.length, 2);
    assert.deepEqual(
      new Set(rows.map((row): unknown[] => [JSON.parse(row.before), JSON.parse(row.after)])),
      new Set([
        [{ primaryContactStaffId: null }, { primaryContactStaffId: first }],
        [{ primaryContactStaffId: first }, { primaryContactStaffId: last }],
      ]),
    );
  },
);
