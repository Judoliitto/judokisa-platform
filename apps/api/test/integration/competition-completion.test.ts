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
import { deferredCompetitionIntegrations } from "../../src/competitions/deferred-integrations.ts";
import type { ManagedCompetition } from "../../src/competitions/management.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";

// Completing by hand (#171). The daily job and NTF-CMP-004 are in #214.
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const LAHTI = "0193a5c0-0000-7000-8000-000000000201";
const TAMPERE = "0193a5c0-0000-7000-8000-000000000202";
const ROVANIEMI = "0193a5c0-0000-7000-8000-000000000203";
const POHJOISEN = "0193a5c0-0000-7000-8000-000000000204";
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";
const KUOPIO = "0193a5c0-0000-7000-8000-000000000207";
const LEENA = "0193a5c0-0000-7000-8000-000000004106";
const HEIDI = "0193a5c0-0000-7000-8000-000000004110";
const ADMIN = "0193a5c0-0000-7000-8000-000000004108";
const path = "/api/v1";

function fixture() {
  const db = throwAwayDatabase();
  let transactions: TransactionRunner;
  let identity: LocalIdentity;
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    // Test-only roles: Leena manages Tampere; Heidi is Savon's Competition Responsible.
    // Leena's roles on Lahti, Savon and Rovaniemi come from the seed.
    const staff: [string, string, string][] = [
      [LEENA, TAMPERE, "competition_manager"],
      [HEIDI, KUOPIO, "competition_responsible"],
    ];
    for (const [account, competition, role] of staff)
      await db
        .pool()
        .query(
          "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, $4)",
          [randomUUID(), account, competition, role],
        );
  });

  async function client(actor: string | null) {
    const app = createApp({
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
    const headers: Record<string, string> = {};
    if (actor) headers.authorization = "Bearer " + (await identity.signIn(actor)).accessToken;
    const request = (target: string, method: string, version?: string, body?: unknown) =>
      app.request(path + target, {
        method,
        headers: {
          ...headers,
          ...(version ? { "if-match": version } : {}),
          "content-type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return {
      request,
      complete: (id: string, version?: string, body?: unknown) =>
        request("/competitions/" + id + "/complete", "POST", version, body),
      read: async (id: string) =>
        managed(await app.request(path + "/manage/competitions/" + id, { headers })),
    };
  }

  async function audits(id: string, actions: string[]) {
    const { rows } = await db
      .pool()
      .query<{ action: string; actor_account_id: string; before: string; after: string }>(
        `SELECT action, actor_account_id, before, after FROM audit_entries
          WHERE entity_id = $1 AND action = ANY($2) ORDER BY occurred_at, id`,
        [id, actions],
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
  assert.equal(((await response.json()) as { code: string }).code, code);
}

describe("completing competitions", () => {
  const { client, db, audits } = fixture();

  it("authorizes before validating, and refuses drafts, cancelled and completed competitions", async () => {
    clock.set(new Date("2026-11-22T10:00:00+02:00"));
    const anonymous = await client(null);
    const responsible = await client(HEIDI);
    const manager = await client(LEENA);
    const admin = await client(ADMIN);
    const missing = "0193a5c0-0000-7000-8000-000000000299";
    assert.equal((await anonymous.complete(LAHTI)).status, 401);
    assert.equal((await responsible.complete(KUOPIO)).status, 403);
    assert.equal((await manager.complete(POHJOISEN)).status, 403);
    await problem(
      await manager.complete(ROVANIEMI, (await manager.read(ROVANIEMI)).version),
      409,
      "invalid_status_change",
    );
    assert.equal((await manager.complete(missing)).status, 403);
    assert.equal((await admin.complete(missing)).status, 404);
    await problem(await manager.complete(LAHTI), 400, "if_match_required");
    const lahti = await manager.read(LAHTI);
    await problem(await manager.complete(LAHTI, lahti.version, {}), 422, "unknown_field");
    for (const id of [ESPOO, ROVANIEMI, KUOPIO]) {
      const current = await admin.read(id);
      await problem(await admin.complete(id, current.version), 409, "invalid_status_change");
      assert.deepEqual(await admin.read(id), current);
    }
    assert.deepEqual(await manager.read(LAHTI), lahti);
    const audited = [ESPOO, ROVANIEMI, KUOPIO, LAHTI].map((id) =>
      audits(id, ["competition_completed"]),
    );
    for (const entries of await Promise.all(audited)) assert.deepEqual(entries, []);
  });

  it("AC-CMP-015: Lahden Marraskuun Judo 2026 ends today; its manager completes it and registration closes", async () => {
    // An open registration shows that completing closes it.
    await db
      .pool()
      .query("UPDATE competitions SET registration_override = 'open' WHERE id = $1", [LAHTI]);
    // 22.11.2026 00:30 in Finland is still 21.11 in UTC: the end date is Finnish.
    clock.set(new Date("2026-11-21T22:30:00Z"));
    const manager = await client(LEENA);
    const published = await manager.read(LAHTI);
    assert.equal(published.registrationState, "open");
    const stale = published.version;
    await managed(
      await manager.request("/competitions/" + LAHTI + "/logistics", "PATCH", stale, {
        tatamiCount: 4,
      }),
    );
    await problem(await manager.complete(LAHTI, stale), 412, "version_mismatch");
    const current = await manager.read(LAHTI);
    const completed = await managed(await manager.complete(LAHTI, current.version));
    assert.notEqual(completed.version, current.version);
    assert.equal(completed.status, "completed");
    assert.equal(completed.completedAt, clock.now().toISOString());
    assert.equal(completed.registrationState, "closed");
    assert.equal(completed.publishedAt, published.publishedAt);
    const { rows } = await db
      .pool()
      .query("SELECT completed_by_account_id FROM competitions WHERE id = $1", [LAHTI]);
    assert.deepEqual(rows, [{ completed_by_account_id: LEENA }]);
    const page = await manager.request("/competitions/" + completed.slug, "GET");
    assert.equal(page.status, 200);
    assert.partialDeepStrictEqual(await page.json(), {
      status: "completed",
      registrationState: "closed",
    });
    // Final: no status changes back or onwards.
    await problem(await manager.complete(LAHTI, completed.version), 409, "invalid_status_change");
    await problem(
      await manager.request("/competitions/" + LAHTI + "/publish", "POST", completed.version),
      409,
      "invalid_status_change",
    );
    await problem(
      await manager.request("/competitions/" + LAHTI + "/cancel", "POST", completed.version, {
        reason: { fi: "Peruttu.", en: null },
      }),
      409,
      "invalid_status_change",
    );
    assert.deepEqual(await manager.read(LAHTI), completed);
    assert.deepEqual(await audits(LAHTI, ["competition_completed"]), [
      {
        actor: LEENA,
        action: "competition_completed",
        before: { status: "published", completedAt: null, completedByAccountId: null },
        after: {
          status: "completed",
          completedAt: completed.completedAt,
          completedByAccountId: LEENA,
        },
      },
    ]);
  });

  it("AC-CMP-015: Tampereen Talvijudo 2026 ends on 12.12.2026; completing it on 11.12.2026 is denied", async () => {
    // 11.12.2026 23:59 in Finland, the last minute before the end date. Sign in after moving the clock.
    clock.set(new Date("2026-12-11T21:59:00Z"));
    const manager = await client(LEENA);
    const published = await manager.read(TAMPERE);
    await problem(await manager.complete(TAMPERE, published.version), 409, "competition_not_ended");
    assert.deepEqual(await manager.read(TAMPERE), published);
    assert.deepEqual(await audits(TAMPERE, ["competition_completed"]), []);
    // An Administrator may complete it once the end date has begun in Finland.
    clock.set(new Date("2026-12-11T22:00:00Z"));
    const admin = await client(ADMIN);
    const completed = await managed(await admin.complete(TAMPERE, published.version));
    assert.equal(completed.status, "completed");
    assert.equal((await audits(TAMPERE, ["competition_completed"]))[0]?.actor, ADMIN);
  });
});

describe("corrections after completion or cancellation", () => {
  const { client, db, audits } = fixture();

  it("AC-CMP-016: Savon Judo 2026 is completed; its Video Operator replaces the tatami 1 stream with a recording", async () => {
    clock.set(new Date("2026-11-22T10:00:00+02:00"));
    // Test-only: Savon's Video Operator, and the live stream that the recording replaces.
    const operatorId = "0193a5c0-0000-7000-8000-000000004100";
    const live = { tatamiNumber: 1, url: "https://www.youtube.com/live/P2Rsiwl2RYE" };
    const recording = { tatamiNumber: 1, url: "https://www.youtube.com/watch?v=P2Rsiwl2RYE" };
    await db
      .pool()
      .query(
        "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, $4)",
        [randomUUID(), operatorId, KUOPIO, "video_operator"],
      );
    await db.pool().query(
      `INSERT INTO competition_video_streams
         (id, competition_id, tatami_number, url, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $5)`,
      [randomUUID(), KUOPIO, live.tatamiNumber, live.url, clock.now()],
    );
    const operator = await client(operatorId);
    const completed = await operator.read(KUOPIO);
    assert.equal(completed.status, "completed");
    assert.deepEqual(completed.video.streams, [live]);

    const saved = await managed(
      await operator.request("/competitions/" + KUOPIO + "/video", "PUT", completed.version, {
        layout: completed.video.layout,
        streams: [recording],
      }),
    );
    assert.equal(saved.status, "completed");
    assert.deepEqual(saved.video.streams, [recording]);
    assert.deepEqual(await operator.read(KUOPIO), saved);
    assert.deepEqual(await audits(KUOPIO, ["competition_video_changed"]), [
      {
        actor: operatorId,
        action: "competition_video_changed",
        before: { video: completed.video },
        after: { video: saved.video },
      },
    ]);
  });

  it("AC-CMP-016: Savon Judo 2026 is completed; its Competition Responsible corrects its venue and its manager a category name", async () => {
    clock.set(new Date("2026-11-22T10:00:00+02:00"));
    const responsible = await client(HEIDI);
    const completed = await responsible.read(KUOPIO);
    assert.equal(completed.status, "completed");
    const venue = await managed(
      await responsible.request(
        "/competitions/" + KUOPIO + "/logistics",
        "PATCH",
        completed.version,
        {
          venueName: "Kuopion judosali",
        },
      ),
    );
    assert.equal(venue.venueName, "Kuopion judosali");
    assert.equal(venue.status, "completed");
    assert.deepEqual(await audits(KUOPIO, ["competition_logistics_changed"]), [
      {
        actor: HEIDI,
        action: "competition_logistics_changed",
        before: { venueName: completed.venueName },
        after: { venueName: "Kuopion judosali" },
      },
    ]);

    const manager = await client(LEENA);
    const [category] = venue.categories;
    assert.ok(category?.name);
    const name = { fi: category.name.fi + " (korjattu)", en: category.name.en };
    const response = await manager.request(
      "/categories/" + category.id,
      "PATCH",
      category.version,
      {
        name,
      },
    );
    assert.equal(response.status, 200);
    const corrected = await manager.read(KUOPIO);
    assert.deepEqual(corrected.categories[0]?.name, name);
    assert.equal(corrected.status, "completed");
    assert.equal((await audits(category.id, ["category_changed"]))[0]?.actor, LEENA);

    // Status never changes back (BR-CMP-023).
    await problem(
      await manager.request("/competitions/" + KUOPIO + "/settings", "PATCH", corrected.version, {
        status: "published",
      }),
      422,
      "unknown_field",
    );
    assert.equal((await manager.read(KUOPIO)).status, "completed");
  });

  it("BR-CMP-023: an Administrator corrects a cancelled competition, and the change is audit-logged", async () => {
    const admin = await client(ADMIN);
    const cancelled = await admin.read(ROVANIEMI);
    assert.equal(cancelled.status, "cancelled");
    const saved = await managed(
      await admin.request("/competitions/" + ROVANIEMI + "/logistics", "PATCH", cancelled.version, {
        venueName: "Rovaniemen judosali",
      }),
    );
    assert.equal(saved.status, "cancelled");
    assert.equal(saved.venueName, "Rovaniemen judosali");
    assert.equal((await audits(ROVANIEMI, ["competition_logistics_changed"]))[0]?.actor, ADMIN);
  });
});
