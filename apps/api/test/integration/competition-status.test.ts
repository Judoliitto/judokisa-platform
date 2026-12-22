import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { before, describe, it } from "node:test";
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
import { testIntegrations } from "../services.ts";
import type { ManagedCompetition } from "../../src/competitions/management.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import type { Services } from "../../src/route.ts";
import { routes } from "../../src/routes/index.ts";

const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";
const ROVANIEMI = "0193a5c0-0000-7000-8000-000000000203";
const OULU = "0193a5c0-0000-7000-8000-000000000204";
const KUOPIO = "0193a5c0-0000-7000-8000-000000000207";
const VANTAA = "0193a5c0-0000-7000-8000-000000000208";
const LEENA = "0193a5c0-0000-7000-8000-000000004106";
const HEIDI = "0193a5c0-0000-7000-8000-000000004110";
const ADMIN = "0193a5c0-0000-7000-8000-000000004108";
const reason = { fi: "Kilpailupaikka ei ole käytettävissä.", en: "The venue is not available." };
const path = "/api/v1/competitions";

function fixture() {
  const db = throwAwayDatabase();
  let transactions: TransactionRunner;
  let identity: LocalIdentity;
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
  });

  async function client(actor: string | null, overrides: Partial<Services> = {}) {
    const app = createApp({
      routes,
      services: {
        ...testIntegrations(clock),
        clock,
        identity,
        db: db.pool(),
        transactions,
        ...overrides,
      },
      logSink: () => undefined,
    });
    const headers: Record<string, string> = {};
    if (actor) headers.authorization = "Bearer " + (await identity.signIn(actor)).accessToken;
    const write = (
      id: string,
      operation: string,
      version?: string,
      body?: unknown,
      method = "POST",
    ) =>
      app.request(path + "/" + id + "/" + operation, {
        method,
        headers: {
          ...headers,
          ...(version ? { "if-match": version } : {}),
          ...(operation === "categories" ? { "idempotency-key": randomUUID() } : {}),
          "content-type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return {
      write,
      read: async (id: string) =>
        managed(await app.request("/api/v1/manage/competitions/" + id, { headers })),
      publicPage: (key: string) => app.request(path + "/" + key),
      async card(id: string) {
        const response = await app.request(path);
        assert.equal(response.status, 200);
        const { items } = (await response.json()) as { items: { id: string; status: string }[] };
        return items.find((item) => item.id === id);
      },
    };
  }
  async function audits(id: string) {
    const { rows } = await db
      .pool()
      .query<{ action: string; actor_account_id: string; before: string; after: string }>(
        `SELECT action, actor_account_id, before, after FROM audit_entries WHERE entity_id = $1
         AND action IN ('competition_published', 'competition_cancelled')`,
        [id],
      );
    return rows.map((row) => ({
      action: row.action,
      actor: row.actor_account_id,
      before: JSON.parse(row.before) as unknown,
      after: JSON.parse(row.after) as unknown,
    }));
  }
  return { db, client, audits };
}

async function managed(response: Response) {
  assert.equal(response.status, 200);
  const competition = (await response.json()) as ManagedCompetition;
  assert.equal(response.headers.get("etag"), competition.version);
  return competition;
}

async function problem(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  const body = (await response.json()) as {
    code: string;
    errors?: { pointer: string; code: string }[];
  };
  assert.equal(body.code, code);
  return body.errors;
}

describe("competition status requests", () => {
  const { client, db, audits } = fixture();

  it("authorizes each action before validating the request or revealing a missing competition", async () => {
    const anonymous = await client(null);
    const responsible = await client(HEIDI);
    const manager = await client(LEENA);
    const admin = await client(ADMIN);
    for (const action of ["publish", "cancel"]) {
      const missing = "0193a5c0-0000-7000-8000-000000000299";
      assert.equal((await anonymous.write(ESPOO, action)).status, 401);
      assert.equal((await responsible.write(ESPOO, action)).status, 403);
      assert.equal((await manager.write(VANTAA, action)).status, 403);
      assert.equal((await manager.write(missing, action)).status, 403);
      assert.equal((await admin.write(missing, action)).status, 404);
      await problem(await manager.write(ESPOO, action), 400, "if_match_required");
      const completed = await admin.read(KUOPIO);
      await problem(
        await admin.write(
          KUOPIO,
          action,
          completed.version,
          action === "cancel" ? { reason } : undefined,
        ),
        409,
        "invalid_status_change",
      );
    }
    assert.deepEqual(await audits(KUOPIO), []);
  });

  it("requires a nonblank Finnish reason and rejects extra fields on both actions", async () => {
    const manager = await client(LEENA);
    const draft = await manager.read(ESPOO);
    const cancel = (body: unknown) => manager.write(ESPOO, "cancel", draft.version, body);
    for (const body of [
      undefined,
      {},
      { reason: { en: reason.en } },
      { reason: { fi: " ", en: null } },
      { reason: { fi: reason.fi, en: 1 } },
    ])
      await problem(await cancel(body), 422, "validation_failed");
    await problem(await cancel({ reason, status: "published" }), 422, "unknown_field");
    await problem(
      await cancel({ reason: { ...reason, status: "published" } }),
      422,
      "unknown_field",
    );
    await problem(
      await manager.write(ESPOO, "publish", draft.version, { status: "published" }),
      422,
      "unknown_field",
    );
    assert.deepEqual(await manager.read(ESPOO), draft);
    assert.deepEqual(await audits(ESPOO), []);
  });

  it("AC-CMP-013: Leena fixes the missing items, publishes once and cannot return to draft", async () => {
    await db
      .pool()
      .query(
        "DELETE FROM category_weight_classes WHERE category_id IN (SELECT id FROM categories WHERE competition_id = $1)",
        [ESPOO],
      );
    await db.pool().query("DELETE FROM categories WHERE competition_id = $1", [ESPOO]);
    const retries: string[] = [];
    const manager = await client(LEENA, {
      transactions: createTransactionRunner(db.pool(), {
        forcedConflicts: ["competition.change_status"],
        onRetry: ({ name }) => retries.push(name),
      }),
    });
    const draft = await manager.read(ESPOO);
    const settings = (changesAllowedUntil: string) =>
      manager.write(
        ESPOO,
        "settings",
        draft.version,
        { area: "south", changesAllowedUntil },
        "PATCH",
      );
    const invalid = await problem(await settings("2027-02-28T21:59:00Z"), 422, "validation_failed");
    assert.ok(invalid?.some(({ pointer }) => pointer === "/changesAllowedUntil"));
    const incomplete = await managed(await settings("2027-03-01T21:59:00Z"));
    assert.deepEqual(incomplete.setupChecklist, ["street_address", "categories"]);
    const issues = await problem(
      await manager.write(ESPOO, "publish", incomplete.version),
      422,
      "publish_incomplete",
    );
    assert.deepEqual(
      issues,
      incomplete.setupChecklist.map((code) => ({ pointer: "", code })),
    );
    assert.deepEqual(await manager.read(ESPOO), incomplete);
    assert.deepEqual(await audits(ESPOO), []);
    const withAddress = await managed(
      await manager.write(
        ESPOO,
        "logistics",
        incomplete.version,
        { streetAddress: "Espoo" },
        "PATCH",
      ),
    );
    const category = await manager.write(ESPOO, "categories", withAddress.version, {
      code: "OPEN",
      entryType: "individual",
      name: { fi: "Avoin", en: "Open" },
      gender: "both",
      weightClasses: ["open"],
    });
    assert.equal(category.status, 201);
    const ready = await manager.read(ESPOO);
    const stale = await manager.write(ESPOO, "publish", withAddress.version);
    await problem(stale, 412, "version_mismatch");
    assert.equal(stale.headers.get("etag"), ready.version);
    const published = await managed(await manager.write(ESPOO, "publish", ready.version));
    assert.notEqual(published.version, ready.version);
    assert.equal(published.status, "published");
    assert.equal(published.publishedAt, clock.now().toISOString());
    assert.equal((await manager.publicPage(published.slug)).status, 200);
    assert.equal((await manager.card(ESPOO))?.status, "published");
    await problem(
      await manager.write(ESPOO, "publish", published.version),
      409,
      "invalid_status_change",
    );
    await problem(
      await manager.write(ESPOO, "settings", published.version, { status: "draft" }, "PATCH"),
      422,
      "unknown_field",
    );
    assert.deepEqual(await manager.read(ESPOO), published);
    assert.ok(retries.includes("competition.change_status"));
    assert.deepEqual(await audits(ESPOO), [
      {
        actor: LEENA,
        action: "competition_published",
        before: { status: "draft", publishedAt: null },
        after: { status: "published", publishedAt: published.publishedAt },
      },
    ]);
  });
});

// Delivery of NTF-CMP-001 remains open in #212.
describe("cancelling competitions", () => {
  const { client, db, audits } = fixture();

  it("AC-CMP-014: a cancelled draft stays private and notifies nobody", async () => {
    const manager = await client(LEENA, {
      notifications: { notify: () => assert.fail("draft cancellation") },
    });
    const draft = await manager.read(ESPOO);
    const cancelled = await managed(
      await manager.write(ESPOO, "cancel", draft.version, { reason: { fi: reason.fi, en: null } }),
    );
    assert.equal(cancelled.status, "cancelled");
    assert.equal(cancelled.publishedAt, null);
    assert.deepEqual(cancelled.cancellationReason, { fi: reason.fi, en: null });
    assert.equal((await manager.publicPage(cancelled.slug)).status, 404);
    assert.equal((await manager.publicPage(ESPOO)).status, 404);
    assert.equal(await manager.card(ESPOO), undefined);
    await problem(
      await manager.write(ESPOO, "publish", cancelled.version),
      409,
      "invalid_status_change",
    );
    assert.deepEqual(await manager.read(ESPOO), cancelled);
    assert.equal((await audits(ESPOO)).length, 1);
  });

  it("AC-CMP-014: cancelling Rovaniemi is final, retains its public card and records the reason", async () => {
    // Restore the state just before the cancellation in sample-data.md §2.
    await db.pool().query(
      `UPDATE competitions SET status = 'published', cancelled_at = NULL,
       cancellation_reason_fi = NULL, cancellation_reason_en = NULL, registration_override = 'open'
       WHERE id = $1`,
      [ROVANIEMI],
    );
    const recorded: string[] = [];
    const admin = await client(ADMIN, {
      notifications: {
        notify: async (tx, event) => {
          assert.equal(event.id, "NTF-CMP-001");
          const { rows } = await tx.query(
            "SELECT status, cancelled_by_account_id FROM competitions WHERE id = $1",
            [event.competitionId],
          );
          assert.deepEqual(rows, [{ status: "cancelled", cancelled_by_account_id: ADMIN }]);
          recorded.push(event.competitionId);
        },
      },
    });
    const published = await admin.read(ROVANIEMI);
    assert.equal(published.registrationState, "open");
    const cancelled = await managed(
      await admin.write(ROVANIEMI, "cancel", published.version, { reason }),
    );
    assert.notEqual(cancelled.version, published.version);
    assert.equal(cancelled.publishedAt, published.publishedAt);
    assert.equal(cancelled.cancelledAt, clock.now().toISOString());
    assert.equal(cancelled.registrationState, "closed");
    assert.equal((await admin.card(ROVANIEMI))?.status, "cancelled");
    const response = await admin.publicPage(cancelled.slug);
    assert.equal(response.status, 200);
    assert.partialDeepStrictEqual(await response.json(), {
      status: "cancelled",
      registrationState: "closed",
      registeredCount: 58,
      cancellationReason: reason,
      tabs: ["overview"],
    });
    await problem(
      await admin.write(ROVANIEMI, "publish", cancelled.version),
      409,
      "invalid_status_change",
    );
    await problem(
      await admin.write(ROVANIEMI, "cancel", cancelled.version, { reason }),
      409,
      "invalid_status_change",
    );
    assert.deepEqual(recorded, [ROVANIEMI]);
    assert.deepEqual(await audits(ROVANIEMI), [
      {
        actor: ADMIN,
        action: "competition_cancelled",
        before: {
          status: "published",
          cancelledAt: null,
          cancelledByAccountId: null,
          cancellationReason: null,
        },
        after: {
          status: "cancelled",
          cancelledAt: cancelled.cancelledAt,
          cancelledByAccountId: ADMIN,
          cancellationReason: reason,
        },
      },
    ]);
  });

  it("AC-CMP-014: keeps registered and waitlisted entries unchanged", async () => {
    // Iida's T15 -44 waiting list entry (sample-data.md §8).
    await db.pool().query(
      `INSERT INTO entries
       (id,competition_id,category_id,weight_class,status,registered_by_account_id,registered_via,waitlisted_at,created_at,updated_at)
       SELECT $1,competition_id,id,'-44','waitlisted',$2,'guardian',$3,$3,$3
       FROM categories WHERE competition_id=$4 AND code='T15'`,
      [
        "0193a5c0-0000-7000-8000-000000004705",
        "0193a5c0-0000-7000-8000-000000004100",
        clock.now(),
        OULU,
      ],
    );
    const entries = async (id: string) =>
      (
        await db
          .pool()
          .query<{ id: string; status: string; waitlisted_at: Date | null }>(
            "SELECT id, status, waitlisted_at FROM entries WHERE competition_id = $1 ORDER BY id",
            [id],
          )
      ).rows;
    const admin = await client(ADMIN);
    for (const id of [OULU, VANTAA]) {
      const original = await entries(id);
      assert.equal(original.length, id === OULU ? 1 : 4);
      const current = await admin.read(id);
      await managed(await admin.write(id, "cancel", current.version, { reason }));
      assert.deepEqual(await entries(id), original);
    }
  });

  it("rolls back cancellation and the version when the transaction hook fails", async () => {
    const admin = await client(ADMIN, {
      notifications: { notify: () => Promise.reject(new Error("test failure")) },
    });
    const current = await admin.read("0193a5c0-0000-7000-8000-000000000201");
    await problem(
      await admin.write(current.id, "cancel", current.version, { reason }),
      500,
      "internal_error",
    );
    assert.deepEqual(await admin.read(current.id), current);
    assert.deepEqual(await audits(current.id), []);
  });

  it("AC-API-002: concurrent cancellations commit once and return the winning ETag to the other request", async () => {
    const admin = await client(ADMIN);
    const current = await admin.read("0193a5c0-0000-7000-8000-000000000202");
    const cancel = () => admin.write(current.id, "cancel", current.version, { reason });
    const responses = await Promise.all([cancel(), cancel()]);
    const [saved, stale] = responses.sort((a, b) => a.status - b.status);
    const cancelled = await managed(saved);
    await problem(stale, 412, "version_mismatch");
    assert.equal(stale.headers.get("etag"), cancelled.version);
    assert.deepEqual(await admin.read(current.id), cancelled);
    assert.equal((await audits(current.id)).length, 1);
  });
});
