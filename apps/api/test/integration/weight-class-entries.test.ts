// The entries of each weight class as the competition's managers read them, and removing the
// classes a merge left empty. "Today" is 22.11.2026. The spread of P11's entries over its
// classes and Leena Virtanen's Competition Manager role there exist only in the test database
// (specs/sample-data.md §2.4).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import type { ManagedCompetition } from "../../src/competitions/management.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const TALVIJUDO = id(202);
const P11 = id(40206);
const LEENA = id(4106);
const SANNA = id(4100);

let identity: LocalIdentity;
let transactions: TransactionRunner;

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}

async function send(
  accountId: string | null,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const app = createApp({
    routes,
    services: { ...testIntegrations(clock), clock, db: db.pool(), identity, transactions },
    logSink: () => undefined,
  });
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      ...(accountId && {
        authorization: `Bearer ${(await identity.signIn(accountId)).accessToken}`,
      }),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function p11() {
  const response = await send(LEENA, "GET", `/manage/competitions/${TALVIJUDO}`);
  assert.equal(response.status, 200);
  const competition = (await response.json()) as ManagedCompetition;
  const category = competition.categories.find((each) => each.id === P11);
  assert.ok(category);
  return category;
}

const entriesOf = async (weightClass: string) =>
  (await p11()).weightClassEntries.find((each) => each.weightClass === weightClass);

/** P11's entries, as identifiers with their class and status. */
const stored = () =>
  query("SELECT id, weight_class, status FROM entries WHERE category_id = $1 ORDER BY id", [P11]);

/** Leaves exactly `count` of P11's entries in the class, and moves the others to -42. */
async function leave(weightClass: string, count: number) {
  await query(
    "UPDATE entries SET weight_class = '-38' WHERE category_id = $1 AND weight_class = $2",
    [P11, weightClass],
  );
  await query(
    `UPDATE entries SET weight_class = $2 WHERE id IN (
       SELECT id FROM entries WHERE category_id = $1 AND weight_class = '-38'
          AND status = 'registered' ORDER BY id LIMIT $3)`,
    [P11, weightClass, count],
  );
}

const setStatus = (weightClass: string, status: string) =>
  query("UPDATE entries SET status = $3 WHERE category_id = $1 AND weight_class = $2", [
    P11,
    weightClass,
    status,
  ]);

async function removeClasses(...removed: string[]) {
  const { weightClasses, version } = await p11();
  const body = { weightClasses: weightClasses.filter((label) => !removed.includes(label)) };
  return {
    version,
    send: () => send(LEENA, "PATCH", `/categories/${P11}`, body, { "if-match": version }),
  };
}

describe("the entries of each weight class", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    const role = await query(
      "SELECT 1 FROM competition_staff WHERE account_id = $1 AND competition_id = $2",
      [LEENA, TALVIJUDO],
    );
    if (!role.length)
      await query(
        "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, 'competition_manager')",
        [id(4512), LEENA, TALVIJUDO],
      );
    for (const table of ["category_weight_classes", "entries"])
      await query(`CREATE TABLE seeded_${table} AS SELECT * FROM ${table}`);
  });
  beforeEach(async () => {
    for (const table of ["category_weight_classes", "entries"]) {
      await query(`DELETE FROM ${table}`);
      await query(`INSERT INTO ${table} SELECT * FROM seeded_${table}`);
    }
  });

  it("AC-REG-118: a manager reads the registered entries of each class, as numbers only", async () => {
    await leave("-34", 1);
    await leave("-30", 5);
    const category = await p11();
    assert.deepEqual(
      category.weightClassEntries.map(({ weightClass }) => weightClass),
      category.weightClasses,
    );
    assert.deepEqual(await entriesOf("-34"), {
      weightClass: "-34",
      registeredCount: 1,
      waitlistedCount: 0,
      hasEntries: true,
      onlyWithdrawnOrRemoved: false,
    });
    assert.equal((await entriesOf("-30"))?.registeredCount, 5);
  });

  it("AC-REG-118: the public categories carry no entries per class, and others can't manage", async () => {
    const published = await send(null, "GET", `/competitions/${TALVIJUDO}/categories`);
    assert.equal(published.status, 200);
    assert.doesNotMatch(await published.text(), /weightClassEntries|hasEntries|waitlistedCount/);
    assert.equal((await send(SANNA, "GET", `/manage/competitions/${TALVIJUDO}`)).status, 404);
  });

  it("BR-REG-121: a manager reads how many wait for each class, apart from the registered", async () => {
    await leave("-34", 3);
    await query(
      `UPDATE entries SET status = 'waitlisted' WHERE id IN (
         SELECT id FROM entries WHERE category_id = $1 AND weight_class = '-34' ORDER BY id LIMIT 2)`,
      [P11],
    );
    const entries = await entriesOf("-34");
    assert.equal(entries?.registeredCount, 1);
    assert.equal(entries.waitlistedCount, 2);
  });

  it("AC-REG-120: the class without entries is removed, and every entry stays where it was", async () => {
    await leave("-34", 0);
    await leave("-30", 1);
    await setStatus("-30", "withdrawn");
    assert.deepEqual(await entriesOf("-34"), {
      weightClass: "-34",
      registeredCount: 0,
      waitlistedCount: 0,
      hasEntries: false,
      onlyWithdrawnOrRemoved: false,
    });
    assert.deepEqual(await entriesOf("-30"), {
      weightClass: "-30",
      registeredCount: 0,
      waitlistedCount: 0,
      hasEntries: true,
      onlyWithdrawnOrRemoved: true,
    });
    const before = await stored();
    for (const locked of ["-30", "-38"]) {
      const response = await (await removeClasses(locked)).send();
      assert.equal(response.status, 409);
    }
    assert.equal((await (await removeClasses("-34")).send()).status, 200);
    const after = await p11();
    assert.equal(after.weightClasses.includes("-34"), false);
    assert.equal(after.weightClassEntries.length, after.weightClasses.length);
    assert.deepEqual(await stored(), before);
  });

  it("AC-REG-120: an entry that lands in the class before saving refuses the change", async () => {
    await leave("-34", 0);
    const edit = await removeClasses("-34");
    await leave("-34", 1);
    const response = await edit.send();
    assert.equal(response.status, 409);
    assert.equal(((await response.json()) as { code: string }).code, "category_has_entries");
    assert.ok((await p11()).weightClasses.includes("-34"));
    // The category's own version didn't change: the next save is judged on the entries.
    assert.equal((await p11()).version, edit.version);
  });

  it("BR-REG-123: a class with only removed entries, or only waiting ones, stays locked", async () => {
    await leave("-34", 1);
    await setStatus("-34", "removed");
    assert.equal((await entriesOf("-34"))?.onlyWithdrawnOrRemoved, true);
    await setStatus("-34", "waitlisted");
    assert.deepEqual(await entriesOf("-34"), {
      weightClass: "-34",
      registeredCount: 0,
      waitlistedCount: (await stored()).filter(
        (each) => each["weight_class"] === "-34" && each["status"] === "waitlisted",
      ).length,
      hasEntries: true,
      onlyWithdrawnOrRemoved: false,
    });
  });
});
