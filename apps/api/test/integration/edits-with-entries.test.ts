// Changing the categories, extra fields and dates of a competition that has entries, made with
// createEntries. "Today" is 22.11.2026. The capacity, the counts and Heidi Laine's Competition
// Manager role exist only in the test database (specs/sample-data.md §2.4).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
import type { EntryView } from "../../src/registration/entry-view.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const TALVIJUDO = id(202);
const T15 = id(40210);
const SOFIAS_ENTRY = id(4710);
const account = { sanna: id(4100), mikko: id(4103), heidi: id(4110) };
const person = { iida: id(4002) };
const jukara = id(1134);

const trainingCamp = {
  key: "training_camp",
  label: { fi: "Harjoitusleiri", en: "Training camp" },
  type: "checkbox",
  required: false,
};
const coach = {
  key: "coach_on_the_mat",
  label: { fi: "Valmentaja matolla", en: "Coach on the mat" },
  type: "text",
  required: true,
};

let identity: LocalIdentity;
let transactions: TransactionRunner;

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}

async function send(
  accountId: string,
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
  const { accessToken } = await identity.signIn(accountId);
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function ok<T>(response: Response): Promise<T> {
  const text = await response.text();
  assert.equal(response.status, 200, text);
  return JSON.parse(text) as T;
}
const refusal = async (response: Response) => [
  response.status,
  ((await response.json()) as { code: string }).code,
];

/** The competition as its manager sees it. */
const managed = async () =>
  ok<ManagedCompetition>(await send(account.heidi, "GET", `/manage/competitions/${TALVIJUDO}`));
async function t15() {
  const category = (await managed()).categories.find((each) => each.id === T15);
  assert.ok(category);
  return category;
}
/** An edit of T15 by the manager, against its current version. */
const editT15 = async (method: "PATCH" | "DELETE", body?: unknown) =>
  send(account.heidi, method, `/categories/${T15}`, body, { "if-match": (await t15()).version });
const editFields = async (items: unknown[]) =>
  send(
    account.heidi,
    "PUT",
    `/competitions/${TALVIJUDO}/extra-fields`,
    { items },
    {
      "if-match": (await managed()).version,
    },
  );

async function register(personId: string, categoryId: string, weightClass: string, extra = {}) {
  const { results } = await ok<{ results: { id: string; status: string }[] }>(
    await send(
      account.sanna,
      "POST",
      `/competitions/${TALVIJUDO}/entries`,
      {
        entries: [
          {
            personId,
            categoryId,
            weightClass,
            clubId: jukara,
            contactEmail: "koti@example.com",
            ...extra,
          },
        ],
      },
      { "idempotency-key": randomUUID() },
    ),
  );
  const [result] = results;
  assert.ok(result?.id, JSON.stringify(results));
  return result;
}
const registerIida = (extra = {}) => register(person.iida, T15, "-44", extra);
/** An entry's status and warnings, as its registrant reads them. */
async function entry(accountId: string, entryId: string) {
  const { status, categoryId, warnings } = await ok<EntryView>(
    await send(accountId, "GET", `/entries/${entryId}`),
  );
  return { status, categoryId, warnings: warnings.map(({ code }) => code) };
}

describe("editing a competition that has entries", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    await query(
      "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, 'competition_manager')",
      [id(4511), account.heidi, TALVIJUDO],
    );
    for (const table of ["competitions", "categories"])
      await query(`CREATE TABLE seeded_${table} AS SELECT * FROM ${table}`);
  });
  beforeEach(async () => {
    for (const table of ["entry_extra_values", "extra_field_definitions"])
      await query(`DELETE FROM ${table}`);
    await query("DELETE FROM entry_participants WHERE entry_id > $1", [id(999999)]);
    await query("DELETE FROM entries WHERE id > $1", [id(999999)]);
    for (const table of ["competitions", "categories"]) {
      await query(`DELETE FROM ${table}`);
      await query(`INSERT INTO ${table} SELECT * FROM seeded_${table}`);
    }
  });

  describe("AC-CMP-011 — Categories with entries", () => {
    it("AC-CMP-011: neither the category nor a weight class with entries can be deleted", async () => {
      const iida = await registerIida();
      const { weightClasses } = await t15();
      assert.deepEqual(await refusal(await editT15("DELETE")), [409, "category_has_entries"]);
      const without = { weightClasses: weightClasses.filter((label) => label !== "-44") };
      assert.deepEqual(await refusal(await editT15("PATCH", without)), [
        409,
        "category_has_entries",
      ]);

      // A withdrawn entry still counts (BR-CMP-017): it keeps its category in the history.
      const { version } = await ok<EntryView>(
        await send(account.sanna, "GET", `/entries/${iida.id}`),
      );
      await ok(
        await send(account.sanna, "POST", `/entries/${iida.id}/withdraw`, undefined, {
          "if-match": version,
        }),
      );
      assert.deepEqual(await refusal(await editT15("PATCH", without)), [
        409,
        "category_has_entries",
      ]);
      assert.deepEqual((await t15()).weightClasses, weightClasses);
    });

    it("AC-CMP-011: a lower maximum age keeps the entries and flags those who are too old", async () => {
      const iida = await registerIida();
      assert.deepEqual((await entry(account.mikko, SOFIAS_ENTRY)).warnings, []);
      assert.equal((await editT15("PATCH", { maxAge: 14 })).status, 200);
      // Sofia is 15 in 2026, Iida 14.
      assert.deepEqual(await entry(account.mikko, SOFIAS_ENTRY), {
        status: "registered",
        categoryId: T15,
        warnings: ["age_ineligible"],
      });
      assert.deepEqual(await entry(account.sanna, iida.id), {
        status: "registered",
        categoryId: T15,
        warnings: [],
      });
    });

    it("AC-CMP-011: a lower capacity moves nobody, and the next entry is waitlisted", async () => {
      await query("UPDATE categories SET registered_count = 40, max_entries = 40 WHERE id = $1", [
        T15,
      ]);
      assert.equal((await editT15("PATCH", { maxEntries: 35 })).status, 200);
      const { registeredCount, maxEntries } = await t15();
      assert.deepEqual([registeredCount, maxEntries], [40, 35]);
      assert.equal((await entry(account.mikko, SOFIAS_ENTRY)).status, "registered");
      assert.equal((await registerIida()).status, "waitlisted");
      assert.equal((await t15()).registeredCount, 40);
    });

    it("BR-CMP-019: moving the competition to another year changes who is eligible", async () => {
      const response = await send(
        account.heidi,
        "PATCH",
        `/competitions/${TALVIJUDO}/settings`,
        { startsOn: "2027-01-09", endsOn: "2027-01-09" },
        { "if-match": (await managed()).version },
      );
      await ok(response);
      // Sofia is 16 in 2027.
      assert.deepEqual((await entry(account.mikko, SOFIAS_ENTRY)).warnings, ["age_ineligible"]);
    });
  });

  describe("AC-CMP-012 — Extra fields after the first entry", () => {
    it("AC-CMP-012: a field with values stays, and a new required one is missing from old entries", async () => {
      assert.equal((await editFields([trainingCamp])).status, 200);
      const iida = await registerIida({ extraValues: [{ key: trainingCamp.key, value: true }] });
      assert.deepEqual(await refusal(await editFields([])), [409, "extra_field_has_values"]);

      assert.equal((await editFields([trainingCamp, coach])).status, 200);
      for (const [accountId, entryId] of [
        [account.sanna, iida.id],
        [account.mikko, SOFIAS_ENTRY],
      ] as const)
        assert.deepEqual(await entry(accountId, entryId), {
          status: "registered",
          categoryId: T15,
          warnings: ["extra_missing"],
        });
      const [row] = await query<{ count: number }>(
        "SELECT count(*)::int AS count FROM entry_extra_values WHERE entry_id = $1",
        [iida.id],
      );
      assert.equal(row?.count, 1);
    });
  });
});
