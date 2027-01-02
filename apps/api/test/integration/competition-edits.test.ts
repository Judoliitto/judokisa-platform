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
  type Tx,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { editCompetition, type ManagedCompetition } from "../../src/competitions/management.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { credentialResolver } from "../../src/principal.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";
const LEENA = "0193a5c0-0000-7000-8000-000000004106";
const HEIDI = "0193a5c0-0000-7000-8000-000000004110";
const ADMIN = "0193a5c0-0000-7000-8000-000000004108";
const SANNA = "0193a5c0-0000-7000-8000-000000004100";
const LAHTI = "0193a5c0-0000-7000-8000-000000000201";
const AURAJOKI = "0193a5c0-0000-7000-8000-000000000209";
const ANTTI = "0193a5c0-0000-7000-8000-000000004109"; // Commission member, manager of AURAJOKI
const VANTAA = "0193a5c0-0000-7000-8000-000000000208";
const action = "competition.edit_logistics";
let identity: LocalIdentity;
let transactions: TransactionRunner;

async function changeVenue(tx: Tx, id: string, venueName: string) {
  const {
    rows: [old],
  } = await tx.query<{ venue_name: string }>("SELECT venue_name FROM competitions WHERE id = $1", [
    id,
  ]);
  assert.ok(old);
  await tx.query("UPDATE competitions SET venue_name = $2 WHERE id = $1", [id, venueName]);
  return { before: { venueName: old.venue_name }, after: { venueName } };
}

async function manager(accountId: string, runner = transactions) {
  const { accessToken } = await identity.signInAccount(accountId);
  const authorization = "Bearer " + accessToken;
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
  const patch = (section: string, fields: unknown, etag?: string, id = ESPOO) =>
    app.request(`/api/v1/competitions/${id}/${section}`, {
      method: "PATCH",
      headers: {
        authorization,
        "content-type": "application/json",
        ...(etag ? { "if-match": etag } : {}),
      },
      body: JSON.stringify(fields),
    });
  return {
    patch,
    app,
    createCategory(fields: unknown, etag: string) {
      return app.request(`/api/v1/competitions/${ESPOO}/categories`, {
        method: "POST",
        headers: {
          authorization,
          "content-type": "application/json",
          "if-match": etag,
          "idempotency-key": randomUUID(),
        },
        body: JSON.stringify(fields),
      });
    },
    async read(id = ESPOO) {
      const response = await app.request("/api/v1/manage/competitions/" + id, {
        headers: { authorization },
      });
      assert.equal(response.status, 200);
      const competition = (await response.json()) as ManagedCompetition;
      assert.equal(response.headers.get("etag"), competition.version);
      return competition;
    },
    putVideo(settings: unknown, etag: string, id = ESPOO) {
      return app.request(`/api/v1/competitions/${id}/video`, {
        method: "PUT",
        headers: { authorization, "content-type": "application/json", "if-match": etag },
        body: JSON.stringify(settings),
      });
    },
    publish(etag: string, id = ESPOO) {
      return app.request(`/api/v1/competitions/${id}/publish`, {
        method: "POST",
        headers: { authorization, "if-match": etag },
      });
    },
    save(venueName: string, etag?: string) {
      return patch("logistics", { venueName }, etag);
    },
  };
}

async function audits() {
  const { rows } = await db.pool().query<{
    id: string;
    actor_account_id: string;
    action: string;
    entity_type: string;
    entity_id: string;
    before: string;
    after: string;
  }>("SELECT id, actor_account_id, action, entity_type, entity_id, before, after FROM audit_entries ORDER BY id");
  return rows;
}

describe("versioned and audited competition edits", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
  });

  it("AC-CMP-008: a Responsible edits logistics and video only, and a manager every part", async () => {
    const heidi = await manager(HEIDI);
    const original = await heidi.read();
    const fee = { entryFee: { fi: "35 € kilpailijalta", en: null } };
    assert.equal((await heidi.patch("settings", fee, original.version)).status, 403);
    const category = await heidi.createCategory(
      {
        code: "OPEN",
        entryType: "individual",
        name: { fi: "Avoin", en: "Open" },
        gender: "both",
        weightClasses: ["open"],
      },
      original.version,
    );
    assert.equal(category.status, 403);
    assert.equal(((await category.json()) as { code: string }).code, "forbidden");
    const smuggled = await heidi.patch("logistics", { ...fee, tatamiCount: 3 }, original.version);
    assert.equal(smuggled.status, 422);
    assert.equal(((await smuggled.json()) as { code: string }).code, "unknown_field");
    assert.deepEqual(await heidi.read(), original);
    const saved = await heidi.patch(
      "logistics",
      { venueName: "Hervannan liikuntahalli", tatamiCount: 3 },
      original.version,
    );
    assert.equal(saved.status, 200);
    const edited = await heidi.read();
    assert.equal(edited.venueName, "Hervannan liikuntahalli");
    assert.equal(edited.tatamiCount, 3);
    // An edit answers with the whole competition, the caller's own rights included.
    assert.deepEqual(await saved.json(), edited);
    const stream = (url: string) => ({
      layout: "grid" as const,
      streams: [{ tatamiNumber: 1, url }],
    });
    const live = stream("https://www.youtube.com/live/P2Rsiwl2RYE");
    assert.equal((await heidi.putVideo(live, edited.version, ESPOO)).status, 200);
    const leena = await manager(LEENA);
    const streamed = await leena.read();
    assert.deepEqual(streamed.video, live);

    // Its manager changes the fee, the venue and a stream address.
    const feeSaved = await leena.patch("settings", fee, streamed.version);
    assert.equal(feeSaved.status, 200);
    const venue = { venueName: "Espoon urheiluhalli" };
    const venueSaved = await leena.patch("logistics", venue, feeSaved.headers.get("etag") ?? "");
    assert.equal(venueSaved.status, 200);
    const recording = stream("https://vimeo.com/123456789");
    const videoVersion = venueSaved.headers.get("etag") ?? "";
    assert.equal((await leena.putVideo(recording, videoVersion, ESPOO)).status, 200);
    const final = await heidi.read();
    assert.deepEqual(final.entryFee, fee.entryFee);
    assert.equal(final.venueName, venue.venueName);
    assert.deepEqual(final.video, recording);
    await transactions.write("test.video", (tx) =>
      tx.query(
        "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, 'video_operator')",
        ["0193a5c0-0000-7000-8000-000000004512", SANNA, ESPOO],
      ),
    );
    const operator = await manager(SANNA);
    assert.equal(
      (await operator.patch("logistics", { tatamiCount: 4 }, final.version)).status,
      403,
    );
    // The same competition; only the caller's own rights differ.
    assert.deepEqual(await operator.read(), {
      ...final,
      entryRights: {
        canView: false,
        canEdit: false,
        canPromote: false,
        canExceedCapacity: false,
      },
      editRights: {
        canEditSettings: false,
        canEditLogistics: false,
        canEditVideo: true,
        canChangeKvLevel: false,
        canChangeStatus: false,
      },
    });
  });

  it("AC-API-002: two managers open settings and the stale PATCH returns the new version", async () => {
    await transactions.write("test.staff", (tx) =>
      tx.query(
        "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, 'competition_manager')",
        ["0193a5c0-0000-7000-8000-000000004511", HEIDI, ESPOO],
      ),
    );
    const leena = await manager(LEENA);
    const heidi = await manager(HEIDI);
    const first = await leena.read();
    const second = await heidi.read();
    const saved = await heidi.patch("settings", { maxEntries: 250 }, second.version);
    assert.equal(saved.status, 200);
    const stale = await leena.patch("settings", { maxEntries: 200 }, first.version);
    assert.equal(stale.status, 412);
    const final = await leena.read();
    assert.equal(final.maxEntries, 250);
    assert.equal(stale.headers.get("etag"), final.version);
    assert.equal(saved.headers.get("etag"), final.version);
  });

  it("BR-API-004: a weak ETag, which CloudFront makes, names the same version", async () => {
    const leena = await manager(LEENA);
    const { version } = await leena.read();
    const saved = await leena.patch("settings", { maxEntries: 240 }, `W/${version}`);
    assert.equal(saved.status, 200);
    const stale = await leena.patch("settings", { maxEntries: 200 }, `W/${version}`);
    assert.equal(stale.status, 412);
  });

  it("requires If-Match before changing anything", async () => {
    const leena = await manager(LEENA);
    const original = await leena.read();
    const history = await audits();
    const response = await leena.save("Korson judosali");
    assert.equal(response.status, 400);
    assert.equal(((await response.json()) as { code: string }).code, "if_match_required");
    assert.deepEqual(await leena.read(), original);
    assert.deepEqual(await audits(), history);
  });

  it("AC-PRV-006: a failed audit insert rolls back Leena's venue and version", async () => {
    const leena = await manager(LEENA);
    const original = await leena.read();
    const history = await audits();
    await db.pool().query("ALTER TABLE audit_entries RENAME TO unavailable_audit_entries");
    try {
      const failure = await leena.save("Korson judosali", original.version);
      assert.equal(failure.status, 500);
      assert.equal(((await failure.json()) as { code: string }).code, "internal_error");
    } finally {
      await db.pool().query("ALTER TABLE unavailable_audit_entries RENAME TO audit_entries");
    }
    assert.deepEqual(await leena.read(), original);
    assert.deepEqual(await audits(), history);
  });

  it("AC-API-002: Leena gets 412 and the current ETag after the other manager saves", async () => {
    const leena = await manager(LEENA);
    const retries: string[] = [];
    const heidi = await manager(
      HEIDI,
      createTransactionRunner(db.pool(), {
        forcedConflicts: [action],
        onRetry: ({ name }) => retries.push(name),
      }),
    );
    const first = await leena.read();
    const second = await heidi.read();
    assert.equal(first.version, second.version);
    const history = await audits();
    const saved = await heidi.save("Korson judosali", second.version);
    assert.equal(saved.status, 200);
    const current = saved.headers.get("etag");
    assert.ok(current);
    assert.notEqual(current, first.version);
    const stale = await leena.save("Hervannan liikuntahalli", first.version);
    assert.equal(stale.status, 412);
    assert.equal(stale.headers.get("etag"), current);
    assert.equal(((await stale.json()) as { code: string }).code, "version_mismatch");
    const final = await leena.read();
    assert.equal(final.version, current);
    assert.equal(final.venueName, "Korson judosali");
    assert.deepEqual(retries, [action]);
    const entries = (await audits()).filter((entry) => !history.some((old) => old.id === entry.id));
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0], {
      id: entries[0]?.id,
      actor_account_id: HEIDI,
      action: "competition_logistics_changed",
      entity_type: "competition",
      entity_id: ESPOO,
      before: JSON.stringify({ venueName: first.venueName }),
      after: JSON.stringify({ venueName: final.venueName }),
    });
  });

  it(
    "two connections racing with the same version commit one edit and append one entry",
    { timeout: 10000 },
    async () => {
      const leena = await manager(LEENA);
      const original = await leena.read();
      const previousAudits = await audits();
      const both = Promise.withResolvers<undefined>();
      let writers = 0;
      const resolve = credentialResolver({ identity, clock, db: db.pool() });
      const save = async (accountId: string, venue: string) => {
        const { accessToken } = await identity.signInAccount(accountId);
        const actor = await resolve(
          new Request("http://localhost", { headers: { authorization: "Bearer " + accessToken } }),
        );
        assert.ok(actor.kind === "account");
        return editCompetition(transactions, clock, {
          competitionId: ESPOO,
          actor,
          action,
          auditAction: "competition_logistics_changed",
          ifMatch: original.version,
          change: async (tx) => {
            if (++writers === 2) both.resolve(undefined);
            await both.promise;
            return changeVenue(tx, ESPOO, venue);
          },
        });
      };
      const results = await Promise.all([
        save(LEENA, "Tapiolan judosali"),
        save(HEIDI, "Hervannan liikuntahalli"),
      ]);
      assert.deepEqual(results.map((r) => r.outcome).sort(), ["ok", "version_mismatch"]);
      const final = await leena.read();
      assert.notEqual(final.version, original.version);
      for (const result of results) {
        if (result.outcome === "version_mismatch") assert.equal(result.etag, final.version);
        // The API adds Leena's rights when it answers.
        const entryRights = {
          canView: true,
          canEdit: true,
          canPromote: true,
          canExceedCapacity: true,
        };
        const editRights = {
          canEditSettings: true,
          canEditLogistics: true,
          canEditVideo: true,
          canChangeKvLevel: false,
          canChangeStatus: true,
        };
        if (result.outcome === "ok")
          assert.deepEqual({ ...result.competition, entryRights, editRights }, final);
      }
      const entries = await audits();
      assert.equal(entries.length, previousAudits.length + 1);
      for (const old of previousAudits)
        assert.deepEqual(
          entries.find((e) => e.id === old.id),
          old,
        );
    },
  );

  it("AC-CMP-005: a Competition Manager changes Muu to SC, and to or from KV only as an organizer too", async () => {
    const leena = await manager(LEENA);
    const save = async (accountId: string, level: string) =>
      (await manager(accountId)).patch(
        "settings",
        { level, openCall: level === "KV" },
        (await leena.read()).version,
      );
    assert.equal((await leena.read()).level, "Muu");
    assert.equal((await save(LEENA, "SC")).status, 200);
    const sc = await leena.read();
    assert.equal(sc.level, "SC");
    const history = await audits();
    assert.equal((await save(ANTTI, "KV")).status, 403);
    assert.deepEqual(await leena.read(), sc);
    // Managing the competition isn't enough either (BR-CMP-007).
    assert.equal((await save(LEENA, "KV")).status, 403);
    assert.deepEqual(await leena.read(), sc);
    assert.deepEqual(await audits(), history);
    const organizer = (sql: string) =>
      db.pool().query(sql, [LEENA, "0193a5c0-0000-7000-8000-000000004490"]);
    const grant =
      "INSERT INTO federation_roles (account_id, id, role) VALUES ($1, $2, 'competition_organizer')";
    const remove = "DELETE FROM federation_roles WHERE account_id = $1 AND id = $2";
    await organizer(grant);
    assert.equal((await save(LEENA, "KV")).status, 200);
    const kv = await leena.read();
    assert.equal(kv.level, "KV");
    assert.equal((await save(ANTTI, "SC")).status, 403);
    assert.deepEqual(await leena.read(), kv);
    await organizer(remove);
    assert.equal((await save(LEENA, "Muu")).status, 403);
    assert.equal((await leena.read()).level, "KV");
    await organizer(grant);
    assert.equal((await save(LEENA, "Muu")).status, 200);
    await organizer(remove);
  });

  it("AC-CMP-008: PATCH rejects foreign fields even for an administrator", async () => {
    const admin = await manager(ADMIN);
    const original = await admin.read();
    for (const [section, body] of [
      ["settings", { openCall: true, city: "Espoo" }],
      ["settings", { registrationOverride: "open" }],
      ["settings", { entryFee: { fi: "35 €", en: null, level: "KV" } }],
      ["logistics", { refereeNeed: [{ minLicenseLevel: "A", minCount: 2, openCall: true }] }],
      ["logistics", { videoLayout: "grid" }],
    ] as const) {
      const bad = await admin.patch(section, body, original.version);
      assert.equal(bad.status, 422);
      assert.equal(((await bad.json()) as { code: string }).code, "unknown_field");
    }
    assert.deepEqual(await admin.read(), original);
  });

  it("writes bilingual settings, clears nullable fields and replaces referee needs atomically", async () => {
    const leena = await manager(LEENA);
    const original = await leena.read();
    const settings = {
      entryFee: { fi: "35 € kilpailijalta", en: null },
      waitlistPromotion: "manual",
      openCall: true,
      area: "south",
    };
    const saved = await leena.patch("settings", settings, original.version);
    assert.equal(saved.status, 200);
    const changed = await leena.read();
    assert.deepEqual(await saved.json(), changed);
    assert.deepEqual(changed.entryFee, settings.entryFee);
    assert.equal(changed.openCall, true);
    assert.equal(changed.waitlistPromotion, "manual");
    assert.equal(changed.area, "south");
    const needs = [{ minLicenseLevel: "A", minCount: 2 }];
    const response = await leena.patch(
      "logistics",
      { refereeNeed: needs, refereeTarget: 12, matchDurationMinutes: 4 },
      changed.version,
    );
    assert.equal(response.status, 200);
    const updated = await leena.read();
    assert.deepEqual(updated.refereeNeed, needs);
    assert.equal(updated.refereeTarget, 12);
    assert.equal(updated.matchDurationMinutes, 4);
    assert.equal(
      (await leena.patch("logistics", { refereeNeed: [] }, updated.version)).status,
      200,
    );
    const clear = await leena.patch("settings", { entryFee: null }, (await leena.read()).version);
    assert.equal(clear.status, 200);
    const final = await leena.read();
    assert.equal(final.entryFee, null);
    assert.deepEqual(final.refereeNeed, []);
  });

  it("BR-CMP-009: validates merged dates and Helsinki end of day, naming offending fields", async () => {
    const leena = await manager(LEENA);
    const original = await leena.read();
    for (const [field, value] of [
      ["endsOn", "2027-03-12"],
      ["registrationOpensAt", original.registrationClosesAt],
      ["changesAllowedUntil", "2027-02-28T21:59:00Z"],
      ["changesAllowedUntil", "2027-03-13T22:00:00Z"],
    ] as const) {
      const response = await leena.patch("settings", { [field]: value }, original.version);
      assert.equal(response.status, 422);
      const { errors } = (await response.json()) as { errors: { pointer: string }[] };
      assert.ok(errors.some((e) => e.pointer === "/" + field));
    }
    const last = "2027-03-13T21:59:59.999Z";
    const saved = await leena.patch("settings", { changesAllowedUntil: last }, original.version);
    assert.equal(saved.status, 200);
    assert.equal((await leena.read()).changesAllowedUntil, last);
  });

  it("BR-CMP-013: an edition must be earlier, including when either date changes", async () => {
    const admin = await manager(ADMIN);
    const original = await admin.read();
    for (const previousEditionId of [ESPOO, VANTAA, LEENA]) {
      assert.equal(
        (await admin.patch("settings", { previousEditionId }, original.version)).status,
        422,
      );
    }
    const saved = await admin.patch("settings", { previousEditionId: LAHTI }, original.version);
    assert.equal(saved.status, 200);
    const linked = await admin.read();
    assert.equal(linked.previousEditionId, LAHTI);
    const move = await admin.patch("settings", { startsOn: "2026-11-22" }, linked.version);
    assert.equal(move.status, 422);
    const earlier = await admin.read(LAHTI);
    const late = await admin.patch(
      "settings",
      { startsOn: linked.startsOn, endsOn: linked.endsOn },
      earlier.version,
      LAHTI,
    );
    assert.equal(late.status, 422);
    assert.equal(
      (await admin.patch("settings", { previousEditionId: null }, linked.version)).status,
      200,
    );
  });

  it("a tatami with a stream cannot be removed", async () => {
    const admin = await manager(ADMIN);
    const current = await admin.read(LAHTI);
    const response = await admin.patch("logistics", { tatamiCount: null }, current.version, LAHTI);
    assert.equal(response.status, 409);
    assert.equal(((await response.json()) as { code: string }).code, "tatami_has_stream");
  });

  it("AC-CMP-009: draft name controls the slug, then explicit edits redirect every old public address", async () => {
    const leena = await manager(LEENA);
    const draft = await leena.read();
    const name = "Espoon Kevät-Judo 2027";
    const slug = "kevatjudo-2027";
    assert.equal((await leena.patch("settings", { slug }, draft.version)).status, 422);
    assert.equal((await leena.patch("settings", { name }, draft.version)).status, 200);
    const renamed = await leena.read();
    assert.equal(renamed.slug, "espoon-kevat-judo-2027");
    const get = (key: string) => leena.app.request("/api/v1/competitions/" + key);
    assert.equal((await get(renamed.slug)).status, 404);
    await transactions.write("test.publish", (tx) =>
      tx.query("UPDATE competitions SET status = 'published', published_at = $2 WHERE id = $1", [
        ESPOO,
        clock.now(),
      ]),
    );
    const published = await leena.read();
    const renameAgain = await leena.patch("settings", { name: draft.name }, published.version);
    assert.equal(renameAgain.status, 200);
    const kept = await leena.read();
    assert.equal(kept.slug, renamed.slug);
    for (const taken of ["kv", ESPOO, "lahden-marraskuun-judo-2026"]) {
      assert.equal((await leena.patch("settings", { slug: taken }, kept.version)).status, 422);
    }
    const saved = await leena.patch("settings", { slug }, kept.version);
    assert.equal(saved.status, 200);
    for (const suffix of ["", "/video", "/categories"]) {
      const redirect = await get(kept.slug + suffix);
      assert.equal(redirect.status, 308);
      assert.equal(redirect.headers.get("location"), "/api/v1/competitions/" + slug + suffix);
      assert.equal((await get(slug + suffix)).status, 200);
    }
    assert.equal((await get(draft.slug)).status, 404);
    const latest = await leena.read();
    assert.equal((await leena.patch("settings", { slug: kept.slug }, latest.version)).status, 422);
    assert.equal((await leena.patch("settings", { slug: draft.slug }, latest.version)).status, 200);
    assert.equal(
      (await get(kept.slug)).headers.get("location"),
      "/api/v1/competitions/" + draft.slug,
    );
  });

  it(
    "BR-CMP-015: two simultaneous claims to one address save exactly one redirect",
    { timeout: 10000 },
    async () => {
      const both = Promise.withResolvers<undefined>();
      let writers = 0;
      const racing: TransactionRunner = {
        write: (name, fn) =>
          transactions.write(name, async (tx) => {
            if (name === "competition.edit_settings") {
              await tx.query("SELECT id FROM competitions LIMIT 1");
              if (++writers === 2) both.resolve(undefined);
              await both.promise;
            }
            return fn(tx);
          }),
      };
      const admin = await manager(ADMIN, racing);
      const slug = "espoon-syysjudo-2027";
      const original = await Promise.all([admin.read(VANTAA), admin.read(LAHTI)]);
      const results = await Promise.all(
        original.map(async (c) => admin.patch("settings", { slug }, c.version, c.id)),
      );
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 422]);
      for (const [index, competition] of original.entries()) {
        const old = await admin.app.request("/api/v1/competitions/" + competition.slug);
        if (results[index]?.status === 200) {
          assert.equal(old.status, 308);
          assert.equal(old.headers.get("location"), "/api/v1/competitions/" + slug);
        } else {
          assert.equal(old.status, 200);
          assert.deepEqual(await admin.read(competition.id), competition);
        }
      }
    },
  );

  it("the caller's edit rights are what the edit operations allow them (BR-CMP-007, BR-CMP-014)", async () => {
    const settings = { canEditSettings: true, canEditLogistics: true, canEditVideo: true };
    const manages = { ...settings, canChangeStatus: true };
    const none = {
      canEditSettings: false,
      canEditLogistics: false,
      canEditVideo: false,
      canChangeKvLevel: false,
      canChangeStatus: false,
    };
    const cases = [
      [ADMIN, ESPOO, { ...manages, canChangeKvLevel: true }],
      [LEENA, ESPOO, { ...none, ...manages }],
      [HEIDI, LAHTI, { ...none, canEditLogistics: true, canEditVideo: true }],
      [SANNA, LAHTI, { ...none, canEditVideo: true }],
      // A Commission member sees every competition, and edits the one they manage.
      [ANTTI, ESPOO, none],
      [ANTTI, AURAJOKI, { ...none, ...manages, canChangeKvLevel: true }],
    ] as const;
    for (const [account, id, expected] of cases) {
      const caller = await manager(account);
      const { editRights, level, version } = (await caller.read(id)) as ManagedCompetition & {
        editRights: unknown;
      };
      const message = `${account} on ${id}`;
      assert.deepEqual(editRights, expected, message);
      // An old version is refused with 412 only after the caller's permission is checked.
      const old = "0";
      const allowed = async (response: Response | Promise<Response>, ok = 412) => {
        const { status } = await response;
        assert.ok(status === ok || status === 403, `${message}: ${String(status)}`);
        return status === ok;
      };
      const changeLevel = (to: string, etag: string) =>
        caller.patch("settings", { level: to, openCall: to === "KV" }, etag, id);
      assert.deepEqual(
        {
          canEditSettings: await allowed(caller.patch("settings", { maxEntries: 200 }, old, id)),
          canEditLogistics: await allowed(caller.patch("logistics", { tatamiCount: 4 }, old, id)),
          canEditVideo: await allowed(caller.putVideo({ layout: "grid", streams: [] }, old, id)),
          canChangeKvLevel: await allowed(changeLevel(level === "KV" ? "SC" : "KV", version), 200),
          canChangeStatus: await allowed(caller.publish(old, id)),
        },
        expected,
        message,
      );
    }
  });
});
