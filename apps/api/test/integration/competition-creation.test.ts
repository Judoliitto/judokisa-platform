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
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const responsible = "0193a5c0-0000-7000-8000-000000004110";
const manager = "0193a5c0-0000-7000-8000-000000004106";
const maintainer = "0193a5c0-0000-7000-8000-000000004111";
const admin = "0193a5c0-0000-7000-8000-000000004108";
const commission = "0193a5c0-0000-7000-8000-000000004109";
const dates = { name: "Espoon Syysjudo 2027", startsOn: "2027-10-02", endsOn: "2027-10-02" };
const draft = { ...dates, level: "Muu" };
const kv = { ...dates, level: "KV" };
let transactions: TransactionRunner;
let identity: LocalIdentity;

async function client(actor: string | null, runner = transactions) {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      identity,
      transactions: runner,
      db: db.pool(),
    },
    logSink: () => undefined,
  });
  const headers: Record<string, string> = {};
  if (actor) headers.authorization = "Bearer " + (await identity.signInAccount(actor)).accessToken;
  return {
    post: async (body: unknown, key: string | null = randomUUID(), path = "") => {
      return app.request("/api/v1/competitions" + path, {
        method: "POST",
        headers: {
          ...headers,
          "content-type": "application/json",
          ...(key === null ? {} : { "idempotency-key": key }),
        },
        body: JSON.stringify(body),
      });
    },
    get: (path: string) => app.request(path, { headers }),
    send: (path: string, body?: unknown) =>
      app.request(path, {
        method: "POST",
        headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
  };
}

async function created(response: Response) {
  assert.equal(response.status, 201);
  const competition = (await response.json()) as ManagedCompetition;
  assert.equal(response.headers.get("etag"), competition.version);
  assert.equal(response.headers.get("location"), "/api/v1/manage/competitions/" + competition.id);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(competition.status, "draft");
  return competition;
}

async function counts() {
  const { rows } = await db.pool().query(`SELECT
    (SELECT count(*)::int FROM competitions) AS drafts,
    (SELECT count(*)::int FROM pages) AS pages,
    (SELECT count(*)::int FROM categories) AS categories,
    (SELECT count(*)::int FROM category_weight_classes) AS weights,
    (SELECT count(*)::int FROM competition_creation_results) AS results,
    (SELECT count(*)::int FROM competition_staff) AS staff,
    (SELECT count(*)::int FROM audit_entries) AS audits`);
  return rows[0] as Record<string, number>;
}

async function assignedManager(competitionId: string, accountId: string) {
  const { rows } = await db.pool().query<{
    id: string;
    account_id: string;
    role: string;
    is_primary_contact: boolean;
    assigned_by_account_id: string;
  }>(
    `SELECT id, account_id, role, is_primary_contact, assigned_by_account_id
       FROM competition_staff WHERE competition_id = $1 AND removed_at IS NULL`,
    [competitionId],
  );
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.ok(row);
  assert.deepEqual(row, {
    id: row.id,
    account_id: accountId,
    role: "competition_manager",
    is_primary_contact: false,
    assigned_by_account_id: accountId,
  });
  return row.id;
}

/** Kaisa gives Leena the role Competition Organizer for the time of `run`. */
async function organizer(
  run: (setRole: (to: "grant" | "remove") => Promise<void>) => Promise<void>,
) {
  const role = "competition_organizer";
  const kaisa = await client(admin);
  const setRole = async (to: "grant" | "remove") => {
    const path = `/api/v1/accounts/${manager}/federation-roles`;
    const response = await (to === "grant"
      ? kaisa.send(path, { role })
      : kaisa.send(`${path}/${role}/remove`));
    assert.equal(response.status, 200);
  };
  await setRole("grant");
  try {
    await run(setRole);
  } finally {
    await setRole("remove");
  }
}

describe("competition creation", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
  });

  it("AC-CMP-005 AC-AUTH-007: a Maintainer and a competition's own staff can't create, and visitors need sign-in", async () => {
    const initial = await counts();
    const visitor = await client(null);
    const denied = await Promise.all([maintainer, manager, responsible].map((id) => client(id)));
    for (const [body, path] of [
      [draft, ""],
      [kv, "/kv"],
      [kv, ""],
    ] as const) {
      assert.equal((await visitor.post(body, undefined, path)).status, 401);
      for (const caller of denied) {
        assert.equal((await caller.post(body, undefined, path)).status, 403);
      }
    }
    assert.deepEqual(await counts(), initial);
  });

  it("AC-CMP-005: validates required fields, dates, operation and Idempotency-Key before writing", async () => {
    const initial = await counts();
    const { post } = await client(admin);
    for (const key of [null, "invalid"]) assert.equal((await post(draft, key)).status, 400);
    for (const field of Object.keys(draft)) {
      const result = await post({ ...draft, [field]: undefined });
      assert.equal(result.status, 422);
      assert.deepEqual(((await result.json()) as { errors: unknown }).errors, [
        { pointer: "/" + field, code: "required" },
      ]);
    }
    for (const body of [
      null,
      [],
      { ...draft, name: "  " },
      { ...draft, name: "a".repeat(201) },
      { ...draft, level: "other" },
      { ...draft, endsOn: "2027-02-29" },
      { ...draft, status: "published" },
      { ...draft, copyFromCompetitionId: randomUUID() },
    ]) {
      assert.equal((await post(body)).status, 422);
    }
    assert.equal((await post(draft, undefined, "/kv")).status, 422);
    const reversed = await post({ ...draft, startsOn: "2027-10-03" });
    assert.equal(reversed.status, 422);
    assert.deepEqual(
      ((await reversed.json()) as { errors: { pointer: string }[] }).errors.map((e) => e.pointer),
      ["/startsOn", "/endsOn"],
    );
    assert.deepEqual(await counts(), initial);
  });

  it("AC-CMP-005: applies the name length limit after trimming", async () => {
    const { post } = await client(admin);
    const key = randomUUID();
    const name = draft.name.padEnd(200, "a");
    const competition = await created(await post({ ...draft, name: " " + name + " " }, key));
    assert.equal(competition.name, name);

    const trimmed = await post({ ...draft, name }, key);
    assert.equal(trimmed.status, 409);
    assert.equal(((await trimmed.json()) as { code: string }).code, "idempotency_key_reused");
  });

  it("AC-CMP-005: Administrator creates a draft and saves an audited manager assignment", async () => {
    const { post, get } = await client(admin);
    const competition = await created(await post(draft));
    assert.equal(competition.slug, "espoon-syysjudo-2027");
    assert.equal(competition.level, draft.level);
    assert.equal(competition.name, draft.name);
    assert.equal(competition.startsOn, draft.startsOn);
    assert.equal(competition.endsOn, draft.endsOn);
    assert.deepEqual(
      await (await get("/api/v1/manage/competitions/" + competition.id)).json(),
      competition,
    );
    assert.equal((await get("/api/v1/competitions/" + competition.slug)).status, 404);
    const staffId = await assignedManager(competition.id, admin);
    const { rows } = await db.pool().query<{
      actor_account_id: string;
      action: string;
      entity_type: string;
      before: null;
      after: string;
    }>(
      `SELECT actor_account_id, action, entity_type, before, after FROM audit_entries
        WHERE entity_id IN ($1, $2) ORDER BY action`,
      [competition.id, staffId],
    );
    assert.deepEqual(
      rows.map((row) => ({ ...row, after: JSON.parse(row.after) as unknown })),
      [
        {
          actor_account_id: admin,
          action: "competition_created",
          entity_type: "competition",
          before: null,
          after: { ...draft, slug: competition.slug, status: "draft" },
        },
        {
          actor_account_id: admin,
          action: "competition_staff_added",
          entity_type: "competition_staff",
          before: null,
          after: { competitionId: competition.id, accountId: admin, role: "competition_manager" },
        },
      ],
    );
  });

  it("AC-CMP-005: Administrators, Commission and Organizers create KV and non-KV and can edit their drafts", async () => {
    const key = randomUUID();
    const kvIds = new Set<string>();
    const create = async (actor: string) => {
      const caller = await client(actor);
      const response = await caller.post(kv);
      assert.equal(response.status, 422);
      assert.equal(((await response.json()) as { code: string }).code, "kv_needs_kv_operation");

      const domestic = await created(await caller.post(draft, key));
      const international = await created(await caller.post(dates, key, "/kv"));
      assert.equal(domestic.level, "Muu");
      assert.equal(international.level, "KV");
      assert.equal(international.categories.length, 12);
      kvIds.add(international.id);
      for (const competition of [domestic, international]) {
        await assignedManager(competition.id, actor);
        const settings = await caller.get("/api/v1/manage/competitions/" + competition.id);
        assert.equal(settings.status, 200);
        const payload = (await settings.json()) as { editRights: { canEditSettings: boolean } };
        assert.equal(payload.editRights.canEditSettings, true);
        assert.deepEqual(payload, competition);
      }
    };
    await create(admin);
    await create(commission);
    await organizer(() => create(manager));
    assert.equal(kvIds.size, 3);
  });

  it("AC-CMP-005: removing the draft assignment blocks replay access without restoring it", async () => {
    await organizer(async () => {
      const key = randomUUID();
      const caller = await client(manager);
      const competition = await created(await caller.post(draft, key));
      const staffId = await assignedManager(competition.id, manager);
      await transactions.write("test.remove_creator_assignment", (tx) =>
        tx.query("UPDATE competition_staff SET removed_at = $2 WHERE id = $1", [
          staffId,
          clock.now(),
        ]),
      );
      const initial = await counts();
      assert.equal((await caller.get("/api/v1/manage/competitions/" + competition.id)).status, 404);
      assert.equal((await caller.post(draft, key)).status, 403);
      assert.deepEqual(await counts(), initial);
      assert.equal((await caller.get("/api/v1/manage/competitions/" + competition.id)).status, 404);
    });
  });

  it("AC-CMP-005: an organizer who loses the role can't create, but still manages their own", async () => {
    await organizer(async (setRole) => {
      const caller = await client(manager);
      const own = await created(await caller.post(draft));
      await setRole("remove");
      const initial = await counts();
      assert.equal((await caller.post(draft)).status, 403);
      assert.equal((await caller.post(kv, undefined, "/kv")).status, 403);
      assert.deepEqual(await counts(), initial);
      const managed = await caller.get("/api/v1/manage/competitions/" + own.id);
      assert.equal(managed.status, 200);
      const { editRights } = (await managed.json()) as { editRights: Record<string, boolean> };
      assert.equal(editRights["canEditSettings"], true);
      assert.equal(editRights["canChangeKvLevel"], false);
    });
  });

  it("AC-CMP-005: a Competition Organizer sees no competitions of others", async () => {
    await organizer(async () => {
      const own = await created(await (await client(admin)).post(draft));
      const caller = await client(manager);
      assert.equal((await caller.get("/api/v1/manage/competitions/" + own.id)).status, 404);
    });
  });

  it("AC-CMP-006: defaults follow §3 including the different M21 and N21 minima, with draft pages at every level", async () => {
    const { post } = await client(admin);
    for (const level of ["Muu", "Kata", "Team"]) {
      const competition = await created(await post({ ...draft, level }));
      const { rows } = await db
        .pool()
        .query(
          "SELECT title_fi, title_en, status FROM pages WHERE competition_id = $1 ORDER BY position",
          [competition.id],
        );
      assert.deepEqual(
        rows,
        [
          ["Yleistä", "General info"],
          ["Aikataulu", "Schedule"],
          ["Punnitus", "Weigh-in"],
          ["Osallistumismaksu", "Entry fee & payment"],
          ["Matkat ja majoitus", "Travel & accommodation"],
          ["Yhteystiedot", "Contacts"],
        ].map(([title_fi, title_en]) => ({ title_fi, title_en, status: "draft" })),
      );
      if (level !== "Muu") {
        assert.deepEqual(competition.categories, []);
        continue;
      }
      assert.deepEqual(
        competition.categories.map((c) => [c.code, c.minAge, c.maxAge, c.weightClasses.join(" ")]),
        [
          ["M", 18, null, "-60 -66 -73 -81 -90 -100 +100"],
          ["M21", 18, 21, "-55 -60 -66 -73 -81 -90 +90"],
          ["P18", 15, 18, "-45 -50 -60 -66 -73 -81 +81"],
          ["P15", 13, 15, "-34 -38 -42 -46 -50 -55 -60 -66 +66"],
          ["P13", 11, 13, "-30 -34 -38 -42 -46 -50 -55 +55"],
          ["P11", 9, 11, "-27 -30 -34 -38 -42 -46 -50 -55 +55"],
          ["N", 18, null, "-48 -52 -57 -63 -70 -78 +78"],
          ["N21", 15, 21, "-48 -52 -57 -63 -70 +70"],
          ["T18", 15, 18, "-44 -48 -52 -57 -63 +63"],
          ["T15", 13, 15, "-32 -36 -40 -44 -48 -52 -57 -63 +63"],
          ["T13", 11, 13, "-28 -32 -36 -40 -44 -48 -52 +52"],
          ["T11", 9, 11, "-25 -28 -32 -36 -40 -44 -48 -52 +52"],
        ],
      );
      for (const [i, c] of competition.categories.entries()) {
        assert.equal(c.entryType, "individual");
        assert.equal(c.gender, i < 6 ? "men" : "women");
        assert.equal(c.hasEntries, false);
      }
    }
  });

  it("BR-CMP-015: reserved kv and concurrent name collisions get distinct suffixes", async () => {
    const { post } = await client(admin);
    const reserved = await created(await post({ ...draft, name: "KV" }));
    assert.equal(reserved.slug, "kv-2");
    const [first, second] = await Promise.all([
      post(draft).then(created),
      post(draft).then(created),
    ]);
    assert.notEqual(first.slug, second.slug);
    for (const c of [first, second]) assert.match(c.slug, /^espoon-syysjudo-2027-\d+$/);
  });

  it("BR-API-005: forced retry and simultaneous submissions commit one draft and replay the original snapshot after an edit", async () => {
    const retries: string[] = [];
    const { post } = await client(
      admin,
      createTransactionRunner(db.pool(), {
        forcedConflicts: ["competition.create"],
        onRetry: (info) => retries.push(info.name),
      }),
    );
    const key = randomUUID();
    const initial = await counts();
    const [first, second] = await Promise.all([
      post(draft, key).then(created),
      post(draft, key).then(created),
    ]);
    assert.deepEqual(first, second);
    assert.ok(retries.includes("competition.create"));
    const final = await counts();
    assert.equal(final.drafts, Number(initial.drafts) + 1);
    assert.equal(final.audits, Number(initial.audits) + 2);
    assert.equal(final.staff, Number(initial.staff) + 1);
    assert.equal(final.results, Number(initial.results) + 1);
    assert.equal(final.pages, Number(initial.pages) + 6);
    await transactions.write("test.edit", (tx) =>
      tx.query("UPDATE competitions SET level = 'SC' WHERE id = $1", [first.id]),
    );
    assert.deepEqual(await created(await post({ level: "Muu", ...dates }, key)), first);
    const different = await post({ ...draft, level: "Team" }, key);
    assert.equal(different.status, 409);
    assert.equal(((await different.json()) as { code: string }).code, "idempotency_key_reused");
    assert.deepEqual(await counts(), final);
  });

  it("BR-API-005: racing different bodies on the same key gets one success and one conflict", async () => {
    const { post } = await client(admin);
    const key = randomUUID();
    const initial = await counts();
    const results = await Promise.all([
      post(draft, key),
      post({ ...draft, name: "Espoon Kevätjudo 2027" }, key),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    const final = await counts();
    assert.equal(final.drafts, Number(initial.drafts) + 1);
    assert.equal(final.audits, Number(initial.audits) + 2);
    assert.equal(final.staff, Number(initial.staff) + 1);
  });

  it("AC-PRV-006: failed audit rolls back the draft, defaults, creator assignment and key", async () => {
    const { post } = await client(admin);
    const initial = await counts();
    const key = randomUUID();
    await db.pool().query("ALTER TABLE audit_entries RENAME TO unavailable_audit_entries");
    try {
      assert.equal((await post(draft, key)).status, 500);
    } finally {
      await db.pool().query("ALTER TABLE unavailable_audit_entries RENAME TO audit_entries");
    }
    assert.deepEqual(await counts(), initial);
    await created(await post(draft, key));
  });

  it("BR-API-005: a key is reusable after 24 hours, measured from creation and not the last replay", async () => {
    const key = randomUUID();
    const first = await created(await (await client(admin)).post(draft, key));
    clock.advance(24 * 60 * 60 * 1000 - 1);
    const { post } = await client(admin);
    assert.deepEqual(await created(await post(draft, key)), first);
    clock.advance(1);
    const fresh = await created(await post(draft, key));
    assert.notEqual(fresh.id, first.id);
  });
});
