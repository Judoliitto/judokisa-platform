// Exercise the shared edit service through the real router. The PATCH here is a test
// fixture only. #168 owns validation and the production settings/logistics operations.
import assert from "node:assert/strict";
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
import { editCompetition, type ManagedCompetition } from "../../src/competitions/management.ts";
import {
  managedResponse,
  managedScope,
  requireIfMatch,
} from "../../src/competitions/managed-http.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { credentialResolver } from "../../src/principal.ts";
import { defineRoute } from "../../src/route.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";
const LEENA = "0193a5c0-0000-7000-8000-000000004106";
const HEIDI = "0193a5c0-0000-7000-8000-000000004110";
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
  const { accessToken } = await identity.signIn(accountId);
  const authorization = "Bearer " + accessToken;
  const fixture = defineRoute({
    operationId: "updateCompetitionLogistics",
    method: "patch",
    path: "/competitions/{competitionId}/logistics",
    permission: action,
    scope: managedScope,
    handler: async ({ principal, params, body, ifMatch }) => {
      assert.ok(principal.kind === "account");
      const competitionId = params.competitionId ?? "";
      const result = await editCompetition(runner, clock, {
        competitionId,
        ifMatch: requireIfMatch(ifMatch),
        actor: principal,
        action,
        auditAction: "competition_logistics_changed",
        change: (tx) => changeVenue(tx, competitionId, (body as { venueName: string }).venueName),
      });
      return managedResponse(result);
    },
  });
  const app = createApp({
    routes: [...routes.filter((route) => route.operationId === "getManagedCompetition"), fixture],
    services: { clock, identity, db: db.pool(), transactions: runner },
    logSink: () => undefined,
  });
  return {
    async read() {
      const response = await app.request("/api/v1/manage/competitions/" + ESPOO, {
        headers: { authorization },
      });
      assert.equal(response.status, 200);
      const competition = (await response.json()) as ManagedCompetition;
      assert.equal(response.headers.get("etag"), competition.version);
      return competition;
    },
    save(venueName: string, etag?: string) {
      return app.request(`/api/v1/competitions/${ESPOO}/logistics`, {
        method: "PATCH",
        headers: {
          authorization,
          "content-type": "application/json",
          ...(etag ? { "if-match": etag } : {}),
        },
        body: JSON.stringify({ venueName }),
      });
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
    await transactions.write("test.staff", (tx) =>
      tx.query(
        "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, 'competition_manager')",
        ["0193a5c0-0000-7000-8000-000000004511", HEIDI, ESPOO],
      ),
    );
  });

  it("requires If-Match before changing anything", async () => {
    const leena = await manager(LEENA);
    const original = await leena.read();
    const response = await leena.save("Korson judosali");
    assert.equal(response.status, 400);
    assert.equal(((await response.json()) as { code: string }).code, "if_match_required");
    assert.deepEqual(await leena.read(), original);
    assert.deepEqual(await audits(), []);
  });

  it("AC-PRV-006: a failed audit insert rolls back Leena's venue and version", async () => {
    const leena = await manager(LEENA);
    const original = await leena.read();
    await db.pool().query("ALTER TABLE audit_entries RENAME TO unavailable_audit_entries");
    try {
      const failure = await leena.save("Korson judosali", original.version);
      assert.equal(failure.status, 500);
      assert.equal(((await failure.json()) as { code: string }).code, "internal_error");
    } finally {
      await db.pool().query("ALTER TABLE unavailable_audit_entries RENAME TO audit_entries");
    }
    assert.deepEqual(await leena.read(), original);
    assert.deepEqual(await audits(), []);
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
    const entries = await audits();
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
        const { accessToken } = await identity.signIn(accountId);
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
        if (result.outcome === "ok") assert.deepEqual(result.competition, final);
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

  // #168 owns the production settings PATCH. This fixture exercises BR-CMP-007
  // through the same router and edit transaction without implementing its other fields.
  it("AC-CMP-005: Leena can change Muu to SC but only an authorized editor can move to or from KV", async () => {
    const fixture = defineRoute({
      operationId: "updateCompetitionSettings",
      method: "patch",
      path: "/competitions/{competitionId}/settings",
      permission: "competition.edit_settings",
      scope: managedScope,
      handler: async ({ principal, params, body, ifMatch }) => {
        assert.ok(principal.kind === "account");
        const competitionId = params.competitionId ?? "";
        const { level } = body as { level: string };
        return managedResponse(
          await editCompetition(transactions, clock, {
            competitionId,
            ifMatch: requireIfMatch(ifMatch),
            actor: principal,
            action: "competition.edit_settings",
            auditAction: "competition_settings_changed",
            change: async (tx) => {
              await tx.query("UPDATE competitions SET level = $2 WHERE id = $1", [
                competitionId,
                level,
              ]);
              return { before: null, after: { level } };
            },
          }),
        );
      },
    });
    const app = createApp({
      routes: [fixture],
      services: { clock, identity, transactions, db: db.pool() },
      logSink: () => undefined,
    });
    const leena = await manager(LEENA);
    const admin = "0193a5c0-0000-7000-8000-000000004108";
    const save = async (accountId: string, level: string) => {
      const { accessToken } = await identity.signIn(accountId);
      return app.request(`/api/v1/competitions/${ESPOO}/settings`, {
        method: "PATCH",
        headers: {
          authorization: "Bearer " + accessToken,
          "if-match": (await leena.read()).version,
          "content-type": "application/json",
        },
        body: JSON.stringify({ level }),
      });
    };
    assert.equal((await leena.read()).level, "Muu");
    assert.equal((await save(LEENA, "SC")).status, 200);
    const sc = await leena.read();
    assert.equal(sc.level, "SC");
    const history = await audits();
    assert.equal((await save(LEENA, "KV")).status, 403);
    assert.deepEqual(await leena.read(), sc);
    assert.deepEqual(await audits(), history);
    assert.equal((await save(admin, "KV")).status, 200);
    const kv = await leena.read();
    assert.equal(kv.level, "KV");
    assert.equal((await save(LEENA, "SC")).status, 403);
    assert.deepEqual(await leena.read(), kv);
    assert.equal((await save(admin, "Muu")).status, 200);
  });
});
