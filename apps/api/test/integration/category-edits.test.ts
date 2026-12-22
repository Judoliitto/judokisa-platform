import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { deferredCompetitionIntegrations } from "../../src/competitions/deferred-integrations.ts";
import type { ManagedCompetition } from "../../src/competitions/management.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";
const LAHTI = "0193a5c0-0000-7000-8000-000000000201";
const POHJOISEN = "0193a5c0-0000-7000-8000-000000000204";
const TAMPERE = "0193a5c0-0000-7000-8000-000000000202";
const TAMPERE_ENTRY = "0193a5c0-0000-7000-8000-000000004700";
const LEENA = "0193a5c0-0000-7000-8000-000000004106";
const ADMIN = "0193a5c0-0000-7000-8000-000000004108";

type ManagedCategory = ManagedCompetition["categories"][number];

const openCategory = {
  code: "OPEN",
  entryType: "individual",
  name: { fi: "Avoin", en: "Open" },
  gender: "both",
  minAge: 0,
  maxAge: 0,
  weightClasses: ["open"],
};
const tatami = {
  key: "tatami",
  label: { fi: "Tatami", en: "Tatami" },
  type: "select",
  required: false,
  options: [
    { fi: "1", en: null },
    { fi: "2", en: null },
  ],
};

let identity: LocalIdentity;
let app: ReturnType<typeof createApp>;

async function client(accountId = LEENA) {
  const { accessToken } = await identity.signIn(accountId);
  const authorization = "Bearer " + accessToken;
  const request = (path: string, method: string, data?: unknown, etag?: string, key?: string) =>
    app.request("/api/v1" + path, {
      method,
      headers: {
        authorization,
        ...(data === undefined ? {} : { "content-type": "application/json" }),
        ...(etag === undefined ? {} : { "if-match": etag }),
        ...(key === undefined ? {} : { "idempotency-key": key }),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  return {
    request,
    async read(id = ESPOO) {
      const result = await request("/manage/competitions/" + id, "GET");
      assert.equal(result.status, 200);
      const competition = (await result.json()) as ManagedCompetition;
      assert.equal(result.headers.get("etag"), competition.version);
      return competition;
    },
  };
}

const createPath = `/competitions/${ESPOO}/categories`;

describe("competition category and extra field edits", () => {
  before(async () => {
    const transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    app = createApp({
      routes,
      services: {
        ...deferredCompetitionIntegrations,
        clock,
        identity,
        db: db.pool(),
        transactions,
      },
      logSink: () => undefined,
    });
  });

  it("AC-CMP-010: saves ordered weights and rejects invalid or missing individual weights", async () => {
    const manager = await client();
    const before = await manager.read();
    const p15 = before.categories.find(({ code }) => code === "P15");
    assert.ok(p15);
    const path = "/categories/" + p15.id;
    const valid = ["-34", "-38", "-42", "+42"];
    const first = await manager.request(path, "PATCH", { weightClasses: valid }, p15.version);
    assert.equal(first.status, 200);
    const saved = (await first.json()) as ManagedCategory;
    assert.deepEqual(saved.weightClasses, valid);
    assert.equal(first.headers.get("etag"), saved.version);
    const stale = await manager.request(path, "PATCH", { weightClasses: ["open"] }, p15.version);
    assert.equal(stale.status, 412);
    assert.equal(stale.headers.get("etag"), saved.version);
    for (const weightClasses of [["-38", "-34", "+34"], [], ["-42", "+43"], ["open", "-42"]]) {
      const invalid = await manager.request(path, "PATCH", { weightClasses }, saved.version);
      assert.equal(invalid.status, 422);
    }
    const last = await manager.request(path, "PATCH", { weightClasses: ["open"] }, saved.version);
    assert.equal(last.status, 200);
    assert.deepEqual(((await last.json()) as ManagedCategory).weightClasses, ["open"]);
    const after = await manager.read();
    assert.notEqual(after.version, before.version);
  });

  it("creates and replays one category with its original version and cannot replay across competitions", async () => {
    const manager = await client(ADMIN);
    const before = await manager.read();
    const key = randomUUID();
    assert.equal(
      (await manager.request(createPath, "POST", openCategory, before.version)).status,
      400,
    );
    const made = await manager.request(createPath, "POST", openCategory, before.version, key);
    assert.equal(made.status, 201);
    const category = (await made.json()) as ManagedCategory;
    assert.equal(made.headers.get("location"), "/api/v1/categories/" + category.id);
    const after = await manager.read();
    assert.equal(made.headers.get("etag"), after.version);
    assert.deepEqual(after.categories.at(-1), category);
    assert.equal(category.minAge, 0);
    assert.equal(category.maxAge, 0);
    const replay = await manager.request(createPath, "POST", openCategory, before.version, key);
    assert.equal(replay.status, 201);
    assert.equal(replay.headers.get("etag"), after.version);
    assert.deepEqual(await replay.json(), category);
    const other = await manager.read(LAHTI);
    const reused = await manager.request(
      `/competitions/${LAHTI}/categories`,
      "POST",
      openCategory,
      other.version,
      key,
    );
    assert.equal(reused.status, 409);
    assert.deepEqual(await manager.read(LAHTI), other);
    const duplicate = await manager.request(
      createPath,
      "POST",
      openCategory,
      after.version,
      randomUUID(),
    );
    assert.equal(duplicate.status, 422);
    const { rows } = await db
      .pool()
      .query(
        "SELECT id FROM audit_entries WHERE action = 'category_created' AND entity_id = $1 AND actor_account_id = $2",
        [category.id, ADMIN],
      );
    assert.equal(rows.length, 1);
  });

  it("reorders a complete list and deletes an empty category with its own version", async () => {
    const manager = await client();
    const before = await manager.read();
    const category = before.categories.find(({ code }) => code === "OPEN");
    assert.ok(category);
    const categoryIds = before.categories.map(({ id }) => id).reverse();
    const path = `/competitions/${ESPOO}/category-order`;
    assert.equal(
      (await manager.request(path, "PUT", { categoryIds: categoryIds.slice(1) }, before.version))
        .status,
      422,
    );
    const result = await manager.request(path, "PUT", { categoryIds }, before.version);
    assert.equal(result.status, 200);
    const reordered = (await result.json()) as ManagedCompetition;
    assert.deepEqual(
      reordered.categories.map(({ id }) => id),
      categoryIds,
    );
    assert.equal(
      (await manager.request("/categories/" + category.id, "DELETE", undefined, category.version))
        .status,
      204,
    );
    const after = await manager.read();
    assert.notEqual(after.version, reordered.version);
    assert.deepEqual(
      after.categories.map(({ id }) => id),
      categoryIds.filter((id) => id !== category.id),
    );
  });

  it("replaces extra fields by key, rejects invalid options and preserves the existing field ID", async () => {
    const manager = await client();
    const path = `/competitions/${ESPOO}/extra-fields`;
    const before = await manager.read();
    const invalid = await manager.request(
      path,
      "PUT",
      { items: [{ ...tatami, options: [] }] },
      before.version,
    );
    assert.equal(invalid.status, 422);
    const saved = await manager.request(path, "PUT", { items: [tatami] }, before.version);
    assert.equal(saved.status, 200);
    const draft = (await saved.json()) as ManagedCompetition;
    assert.deepEqual(draft.extraFields, [{ ...tatami, hasValues: false }]);
    const fieldIds = async () =>
      (
        await db
          .pool()
          .query<{ id: string }>(
            "SELECT id FROM extra_field_definitions WHERE competition_id = $1 AND key = 'tatami'",
            [ESPOO],
          )
      ).rows;
    const ids = await fieldIds();
    assert.equal(ids.length, 1);
    const replacement = { ...tatami, options: [...tatami.options].reverse(), required: true };
    const updated = await manager.request(path, "PUT", { items: [replacement] }, draft.version);
    assert.equal(updated.status, 200);
    assert.deepEqual(((await updated.json()) as ManagedCompetition).extraFields, [
      { ...replacement, hasValues: false },
    ]);
    assert.deepEqual(await fieldIds(), ids);
    const stale = await manager.request(path, "PUT", { items: [] }, before.version);
    assert.equal(stale.status, 412);
    assert.equal(stale.headers.get("etag"), updated.headers.get("etag"));
  });

  it("BR-CMP-018: rejects a type change on an extra field with stored values", async () => {
    const admin = await client(ADMIN);
    const path = `/competitions/${TAMPERE}/extra-fields`;
    const before = await admin.read(TAMPERE);
    const field = {
      key: "training_camp",
      label: { fi: "Harjoitusleiri", en: "Training camp" },
      type: "checkbox",
      required: false,
    };
    const saved = await admin.request(path, "PUT", { items: [field] }, before.version);
    assert.equal(saved.status, 200);
    const inserted = await db.pool().query(
      `INSERT INTO entry_extra_values
         (id, entry_id, extra_field_definition_id, value, created_at, updated_at)
       SELECT $1, $2, id, 'true', $3, $3 FROM extra_field_definitions
       WHERE competition_id = $4 AND key = $5`,
      [randomUUID(), TAMPERE_ENTRY, clock.now(), TAMPERE, field.key],
    );
    assert.equal(inserted.rowCount, 1);
    const populated = await admin.read(TAMPERE);
    assert.deepEqual(populated.extraFields, [{ ...field, hasValues: true }]);

    const changed = await admin.request(
      path,
      "PUT",
      { items: [{ ...field, type: "number" }] },
      populated.version,
    );
    assert.equal(changed.status, 409);
    assert.equal(((await changed.json()) as { code: string }).code, "extra_field_has_values");
    assert.deepEqual(await admin.read(TAMPERE), populated);
  });

  it("denies category and extra field edits outside the manager's competition", async () => {
    const admin = await client(ADMIN);
    const manager = await client();
    const other = await admin.read(POHJOISEN);
    const category = other.categories.at(0);
    assert.ok(category);
    const path = "/categories/" + category.id;
    assert.equal(
      (await manager.request(path, "PATCH", { weightClasses: ["open"] }, category.version)).status,
      403,
    );
    assert.equal((await manager.request(path, "DELETE", undefined, category.version)).status, 403);
    assert.equal(
      (
        await manager.request(
          `/competitions/${POHJOISEN}/extra-fields`,
          "PUT",
          { items: [] },
          other.version,
        )
      ).status,
      403,
    );
    assert.deepEqual(await admin.read(POHJOISEN), other);
  });
});
