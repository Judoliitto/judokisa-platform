// updateCompetitionVideo (features/competition-staff-video.md BR-CMP-026, BR-CMP-027) against PostgreSQL.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { isDeepStrictEqual } from "node:util";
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
import { routes } from "../../src/routes/index.ts";

const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
// Lahden Marraskuun Judo 2026: published, 3 tatami, a seeded stream on tatami 1.
const LAHTI = "0193a5c0-0000-7000-8000-000000000201";
// Rovaniemen Joulujudo 2026 is cancelled, Savon Judo 2026 completed.
const ROVANIEMI = "0193a5c0-0000-7000-8000-000000000203";
const SAVO = "0193a5c0-0000-7000-8000-000000000207";
const TAMPERE = "0193a5c0-0000-7000-8000-000000000202";
const LEENA = "0193a5c0-0000-7000-8000-000000004106"; // Manager of Lahti in these tests.
const RESPONSIBLE = "0193a5c0-0000-7000-8000-000000004110"; // Of Lahti.
const OPERATOR = "0193a5c0-0000-7000-8000-000000004100"; // Video Operator of Lahti and Savo.
const ADMIN = "0193a5c0-0000-7000-8000-000000004108";
const YOUTUBE = "https://www.youtube.com/watch?v=P2Rsiwl2RYE";
const VIMEO = "https://vimeo.com/123456789";

let db: ReturnType<typeof throwAwayDatabase>;
let transactions: TransactionRunner;
let identity: LocalIdentity;

async function client(actor: string | null, runner: TransactionRunner = transactions) {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      identity,
      db: db.pool(),
      transactions: runner,
    },
    logSink: () => undefined,
  });
  const headers: Record<string, string> = {};
  if (actor) headers.authorization = "Bearer " + (await identity.signInAccount(actor)).accessToken;
  const write = (path: string, method: string, version: string | undefined, body: unknown) =>
    app.request("/api/v1/competitions/" + path, {
      method,
      headers: {
        ...headers,
        ...(version ? { "if-match": version } : {}),
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  return {
    video: (id: string, version: string | undefined, body: unknown) =>
      write(id + "/video", "PUT", version, body),
    logistics: (id: string, version: string, body: unknown) =>
      write(id + "/logistics", "PATCH", version, body),
    async read(id: string) {
      const response = await app.request("/api/v1/manage/competitions/" + id, { headers });
      return managed(response);
    },
    async page(id: string) {
      const response = await app.request("/api/v1/competitions/" + id + "/video");
      assert.equal(response.status, 200);
      return (await response.json()) as {
        layout: string;
        streams: { tatamiNumber: number; provider: string }[];
      };
    },
  };
}

async function managed(response: Response) {
  assert.equal(response.status, 200);
  const competition = (await response.json()) as ManagedCompetition;
  assert.equal(response.headers.get("etag"), competition.version);
  return competition;
}

async function problem(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  const body = (await response.json()) as { code: string; errors?: { pointer: string }[] };
  assert.equal(body.code, code);
  return body.errors?.map((error) => error.pointer);
}

async function audits(id: string) {
  const { rows } = await db
    .pool()
    .query<{ actor_account_id: string; before: string; after: string }>(
      `SELECT actor_account_id, before, after FROM audit_entries
        WHERE entity_id = $1 AND action = 'competition_video_changed' ORDER BY id`,
      [id],
    );
  return rows.map((row) => ({
    actor: row.actor_account_id,
    before: JSON.parse(row.before) as unknown,
    after: JSON.parse(row.after) as unknown,
  }));
}

describe("updateCompetitionVideo", () => {
  db = throwAwayDatabase();
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    // Savon's Video Operator. Lahti's manager and Video Operator come from the seed.
    await db.pool().query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role)
     VALUES ($1, $2, $3, 'video_operator')`,
      ["0193a5c0-0000-7000-8000-000000004903", OPERATOR, SAVO],
    );
  });

  it("AC-CMP-018: accepts only YouTube and Vimeo streams on the competition's tatamis", async () => {
    const responsible = await client(RESPONSIBLE);
    let current = await responsible.read(LAHTI);
    const one = { tatamiNumber: 1, url: YOUTUBE };
    const save = (streams: unknown[]) =>
      responsible.video(LAHTI, current.version, { layout: "single_with_selector", streams });

    current = await managed(await save([one]));
    const page = await responsible.page(LAHTI);
    assert.equal(page.layout, "single_with_selector");
    assert.deepEqual(
      page.streams.map(({ tatamiNumber, provider }) => [tatamiNumber, provider]),
      [[1, "youtube"]],
    );

    assert.deepEqual(
      await problem(await save([one, { tatamiNumber: 4, url: YOUTUBE }]), 422, "validation_failed"),
      ["/streams/1/tatamiNumber"],
    );
    assert.deepEqual(
      await problem(
        await save([one, { tatamiNumber: 2, url: "http://example.com/live" }]),
        422,
        "validation_failed",
      ),
      ["/streams/1/url"],
    );
    assert.deepEqual(await responsible.read(LAHTI), current);

    // Sent out of order; stored and shown in tatami order.
    current = await managed(await save([{ tatamiNumber: 3, url: VIMEO }, one]));
    assert.deepEqual(current.video.streams, [one, { tatamiNumber: 3, url: VIMEO }]);

    const manager = await client(LEENA);
    await problem(
      await manager.logistics(LAHTI, current.version, { tatamiCount: 2 }),
      409,
      "tatami_has_stream",
    );
    assert.equal((await manager.read(LAHTI)).tatamiCount, 3);
  });

  it("AC-CMP-018: reports the request index and rolls back an unknown tatami", async () => {
    const responsible = await client(RESPONSIBLE);
    const current = await responsible.read(LAHTI);
    const history = await audits(LAHTI);
    const body = {
      layout: "grid",
      streams: [
        { tatamiNumber: 4, url: VIMEO },
        { tatamiNumber: 1, url: YOUTUBE },
      ],
    };
    await problem(await responsible.video(LAHTI, '"1"', body), 412, "version_mismatch");
    assert.deepEqual(
      await problem(
        await responsible.video(LAHTI, current.version, body),
        422,
        "validation_failed",
      ),
      ["/streams/0/tatamiNumber"],
    );
    assert.deepEqual(await responsible.read(LAHTI), current);
    assert.deepEqual(await audits(LAHTI), history);
  });

  it("replaces the whole list under If-Match and audits each change once", async () => {
    const admin = await client(ADMIN);
    const current = await admin.read(LAHTI);
    const history = await audits(LAHTI);
    const body = { layout: "grid", streams: [], blocks: [] };

    await problem(await admin.video(LAHTI, undefined, body), 400, "if_match_required");
    await problem(await admin.video(LAHTI, '"1"', body), 412, "version_mismatch");

    const saved = await managed(await admin.video(LAHTI, current.version, body));
    assert.deepEqual(saved.video, { layout: "grid", streams: [] });
    assert.notEqual(saved.version, current.version);
    assert.deepEqual((await admin.page(LAHTI)).streams, []);
    // Entries of one instant have no order of their own: compare the new ones as a set.
    const added = async () => (await audits(LAHTI)).filter((entry) => entry.actor === ADMIN);
    const change = {
      actor: ADMIN,
      before: { video: current.video },
      after: { video: saved.video },
    };
    assert.deepEqual(await added(), [change]);
    assert.equal((await audits(LAHTI)).length, history.length + 1);
    await problem(await admin.video(LAHTI, current.version, body), 412, "version_mismatch");

    const again = await managed(await admin.video(LAHTI, saved.version, body));
    assert.deepEqual(again.video, saved.video);
    const entries = await added();
    assert.equal(entries.length, 2);
    assert.ok(entries.some((entry) => isDeepStrictEqual(entry, change)));
    assert.ok(
      entries.some((entry) => isDeepStrictEqual(entry, { actor: ADMIN, before: {}, after: {} })),
    );
  });

  it("BR-CMP-026, BR-CMP-027: rejects malformed settings without saving anything", async () => {
    const admin = await client(ADMIN);
    const current = await admin.read(LAHTI);
    const history = await audits(LAHTI);
    const stream = { tatamiNumber: 1, url: YOUTUBE };
    const bodies: unknown[] = [
      {},
      { streams: [] },
      { layout: "grid" },
      { layout: "list", streams: [] },
      { layout: "grid", streams: {} },
      { layout: "grid", streams: [stream, stream] },
      { layout: "grid", streams: [{ ...stream, tatamiNumber: 0 }] },
      { layout: "grid", streams: [{ ...stream, tatamiNumber: 5 }] },
      { layout: "grid", streams: [{ ...stream, tatamiNumber: 1.5 }] },
      { layout: "grid", streams: [{ tatamiNumber: 1 }] },
      { layout: "grid", streams: [{ ...stream, url: " " + YOUTUBE }] },
      { layout: "grid", streams: [{ ...stream, url: YOUTUBE + "&x=" + "a".repeat(500) }] },
      { layout: "grid", streams: [], blocks: [{ type: "text" }] },
    ];
    for (const body of bodies) {
      await problem(await admin.video(LAHTI, current.version, body), 422, "validation_failed");
    }
    for (const body of [
      { layout: "grid", streams: [], html: "<p>" },
      { layout: "grid", streams: [{ ...stream, embedUrl: YOUTUBE }] },
    ]) {
      await problem(await admin.video(LAHTI, current.version, body), 422, "unknown_field");
    }
    assert.deepEqual(await admin.read(LAHTI), current);
    assert.deepEqual(await audits(LAHTI), history);
  });

  it("BR-CMP-014: only Administrators and the competition's own staff may save", async () => {
    const body = { layout: "grid", streams: [] };
    const anonymous = await client(null);
    assert.equal((await anonymous.video(LAHTI, undefined, body)).status, 401);
    // Allowed, so the version is asked for. A role on one competition gives nothing on another.
    for (const actor of [LEENA, RESPONSIBLE, OPERATOR])
      await problem(
        await (await client(actor)).video(LAHTI, undefined, body),
        400,
        "if_match_required",
      );
    for (const [actor, id] of [
      [LEENA, TAMPERE],
      [RESPONSIBLE, SAVO],
      [OPERATOR, ROVANIEMI],
    ] as const)
      await problem(await (await client(actor)).video(id, undefined, body), 403, "forbidden");
    // The ID only, never the slug.
    const admin = await client(ADMIN);
    const { slug, version } = await admin.read(LAHTI);
    assert.equal((await admin.video(slug, version, body)).status, 404);
  });

  it("answers a NUL in the competition key like an unknown competition", async () => {
    const unknown = "0193a5c0-0000-7000-8000-000000000999";
    const body = { layout: "grid", streams: [] };
    for (const [actor, status, code] of [
      [ADMIN, 404, "not_found"],
      [OPERATOR, 403, "forbidden"],
    ] as const) {
      const caller = await client(actor);
      for (const key of ["%00", "a%00", LAHTI + "%00", unknown]) {
        await problem(await caller.video(key, '"1"', body), status, code);
      }
    }
  });

  it("BR-CMP-023: completed and cancelled competitions keep editable streams", async () => {
    const replacement = [{ tatamiNumber: 1, url: VIMEO }];
    const body = { layout: "grid", streams: replacement };
    const admin = await client(ADMIN);

    // Without a tatami count there is no tatami to stream from.
    await db.pool().query("UPDATE competitions SET tatami_count = NULL WHERE id = $1", [ROVANIEMI]);
    const cancelled = await admin.read(ROVANIEMI);
    await problem(await admin.video(ROVANIEMI, cancelled.version, body), 422, "validation_failed");
    await db.pool().query("UPDATE competitions SET tatami_count = 1 WHERE id = $1", [ROVANIEMI]);

    for (const [actor, id] of [
      [OPERATOR, SAVO],
      [ADMIN, ROVANIEMI],
    ] as const) {
      const editor = await client(actor);
      const current = await editor.read(id);
      const saved = await managed(await editor.video(id, current.version, body));
      assert.deepEqual(saved.video.streams, replacement);
      assert.equal(saved.status, current.status);
    }
  });

  it("retries a write conflict and saves once", async () => {
    const retries: string[] = [];
    const admin = await client(
      ADMIN,
      createTransactionRunner(db.pool(), {
        forcedConflicts: ["video.manage"],
        onRetry: ({ name }) => retries.push(name),
      }),
    );
    const current = await admin.read(LAHTI);
    const history = await audits(LAHTI);
    const streams = [{ tatamiNumber: 2, url: YOUTUBE }];
    const saved = await managed(
      await admin.video(LAHTI, current.version, { layout: "grid", streams }),
    );
    assert.deepEqual(retries, ["video.manage"]);
    assert.deepEqual(saved.video.streams, streams);
    assert.equal((await audits(LAHTI)).length, history.length + 1);
  });
});
