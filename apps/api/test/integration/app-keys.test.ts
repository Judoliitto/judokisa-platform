// App keys against real PostgreSQL (features/open-api.md, slice 8b). Every key is made here at run time
// with the real command, and none is written in this file.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { runAppKeyCli } from "../../src/app-keys/cli.ts";
import { newAppKey } from "../../src/app-keys/key.ts";
import { routes } from "../../src/routes/index.ts";
import { OFFERED_TO_APPS, readContract } from "../contract.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const dbPackage = join(repositoryRoot, "packages", "db");
const MADE = "2027-01-01T12:00:00+02:00";
const clock = testClock(new Date(MADE));
let logs: string[] = [];

interface Row {
  id: string;
  label: string;
  secret_hash: string;
}

/** Runs the command at the time of the test clock. */
async function command(...args: string[]) {
  const lines: string[] = [];
  const code = await runAppKeyCli({
    args,
    env: {
      JUDOKISA_ENV: "local",
      JUDOKISA_CLOCK: clock.now().toISOString(),
      DATABASE_URL: db.url(),
    },
    print: (line) => lines.push(line),
  });
  return { code, text: lines.join("\n") };
}

async function make(label: string, lastDay = "2027-01-31") {
  const { code, text } = await command("make", label, lastDay);
  assert.equal(code, 0, "the key was made");
  const id = /ID: +(\S+)/.exec(text)?.[1] ?? "";
  const key = /Key: +(\S+)/.exec(text)?.[1] ?? "";
  return { id, key, text };
}

function request(path: string, headers: Record<string, string>, init: RequestInit = {}) {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
    },
    logSink: (line) => logs.push(line),
  });
  return app.request(`/api/v1${path}`, { ...init, headers });
}

const competitions = (key: string) => request("/competitions", { "Judokisa-App-Key": key });

async function assertRefused(response: Response) {
  assert.equal(response.status, 401);
  const { traceId, ...body } = (await response.json()) as Record<string, unknown>;
  assert.equal(typeof traceId, "string");
  assert.deepEqual(body, {
    type: "https://judokisa.fi/api/problems/unauthenticated",
    title: "Unauthenticated",
    status: 401,
    code: "unauthenticated",
    detail: "A valid credential is needed for this operation.",
  });
}

describe("app keys on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
  });

  beforeEach(async () => {
    clock.set(new Date(MADE));
    logs = [];
    await db.pool().query("DELETE FROM app_credentials");
    await db.pool().query("DELETE FROM app_clients");
  });

  describe("AC-API-012: a key gives only what is offered to outside apps", () => {
    it("AC-API-012: every other built operation answers 403 operation_not_offered, and nothing is changed", async () => {
      const { key } = await make("tester-1");
      // Every table but the count of the key's requests (BR-API-022).
      const contents = async () => {
        const { rows } = await db.pool().query<{ name: string }>(
          `SELECT table_name AS name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name <> 'app_requests' ORDER BY table_name`,
        );
        const hashes: Record<string, unknown> = {};
        for (const { name } of rows) {
          const { rows: hash } = await db
            .pool()
            .query(`SELECT count(*), md5(string_agg(t::text, '' ORDER BY t::text)) FROM ${name} t`);
          hashes[name] = hash[0];
        }
        return hashes;
      };
      const earlier = await contents();

      const { paths } = readContract();
      const closed = routes.filter(
        ({ path, method }) => !OFFERED_TO_APPS.has(paths?.[path]?.[method]?.["x-public-api"]),
      );
      assert.ok(closed.some(({ operationId }) => operationId === "createCompetition"));
      assert.ok(closed.some(({ operationId }) => operationId === "searchCompetitions"));
      for (const { path, method, operationId } of closed) {
        const response = await request(
          path.replace(/\{\w+\}/g, "0193a5c0-0000-7000-8000-000000000204"),
          { "Judokisa-App-Key": key, "content-type": "application/json" },
          { method: method.toUpperCase(), ...(method === "get" ? {} : { body: "{}" }) },
        );
        assert.equal(response.status, 403, operationId);
        const body = (await response.json()) as Record<string, unknown>;
        assert.equal(body["code"], "operation_not_offered", operationId);
      }
      assert.deepEqual(await contents(), earlier);
    });

    it("BR-API-017: reads the same public data as a visitor", async () => {
      const { key } = await make("tester-1");
      const [withKey, visitor] = await Promise.all([
        competitions(key),
        request("/competitions", {}),
      ]);
      assert.equal(withKey.status, 200);
      const body = await withKey.text();
      assert.equal(body, await visitor.text());
      assert.ok(!body.includes("Espoon Kevätjudo 2027"), "a draft isn't public");
    });

    it("a key with a sign-in token is 400 multiple_credentials", async () => {
      const { key } = await make("tester-1");
      const response = await request("/competitions", {
        "Judokisa-App-Key": key,
        authorization: "Bearer abc",
      });
      assert.equal(response.status, 400);
      assert.equal(
        ((await response.json()) as Record<string, unknown>)["code"],
        "multiple_credentials",
      );
    });
  });

  describe("AC-API-013: revoking one key leaves the others", () => {
    it("AC-API-013: the next request with the revoked key gets 401, and the other key works", async () => {
      const first = await make("tester-1");
      const second = await make("tester-2");
      assert.equal((await competitions(first.key)).status, 200);
      assert.equal((await competitions(second.key)).status, 200);

      assert.deepEqual(await command("revoke", first.id), { code: 0, text: "✓ Revoked" });
      await assertRefused(await competitions(first.key));
      assert.equal((await competitions(second.key)).status, 200);
      const { rows } = await db.pool().query("SELECT id FROM app_clients");
      assert.equal(rows.length, 1, "both are keys of the one pilot app");
    });

    it("BR-API-016: an unknown key, an empty one and one of a suspended app get the same 401", async () => {
      const { key } = await make("tester-1");
      for (const wrong of [newAppKey(), "", "wrong"])
        await assertRefused(await competitions(wrong));
      await db.pool().query("UPDATE app_clients SET status = 'suspended'");
      await assertRefused(await competitions(key));
    });

    it("revoking again keeps the first time, and an unknown ID is told without repeating it", async () => {
      const { id, key } = await make("tester-1");
      await command("revoke", id);
      clock.set(new Date("2027-01-05T12:00:00+02:00"));
      assert.equal((await command("revoke", id)).code, 0);
      assert.match((await command("list")).text, /revoked 2027-01-01/);
      for (const unknown of [key, "0193a5c0-0000-7000-8000-000000000999"]) {
        const { code, text } = await command("revoke", unknown);
        assert.equal(code, 1);
        assert.ok(!text.includes(unknown));
      }
    });
  });

  describe("AC-API-014: an expired key stops working", () => {
    it("AC-API-014: works on its last day until 23:59 Finnish time, and not from 00:00", async () => {
      const { key } = await make("tester-1", "2027-01-31");
      clock.set(new Date("2027-01-31T23:59:59.999+02:00"));
      assert.equal((await competitions(key)).status, 200);
      clock.set(new Date("2027-02-01T00:00:00+02:00"));
      await assertRefused(await competitions(key));
      assert.match((await command("list")).text, /tester-1 {2}expired/);
    });

    it("AC-API-014: the command refuses a last day more than 90 days later, or in the past", async () => {
      for (const lastDay of ["2027-04-02", "2026-12-31", "2027-02-30"]) {
        const { code, text } = await command("make", "tester-1", lastDay);
        assert.equal(code, 1);
        assert.match(text, /90 days/);
      }
      assert.match((await command("list")).text, /No keys/);
      assert.equal((await command("make", "tester-1", "2027-04-01")).code, 0);
    });
  });

  describe("AC-API-015: the key is shown once and never stored or logged", () => {
    it("AC-API-015: only a hash is stored, the log has the key's ID, and the list doesn't have the key", async () => {
      const { id, key, text } = await make("tester-3");
      assert.equal(text.split(key).length, 2, "shown once");

      const { rows } = await db.pool().query<Row>("SELECT * FROM app_credentials");
      assert.equal(rows.length, 1);
      assert.match(rows[0]?.secret_hash ?? "", /^[0-9a-f]{64}$/);
      assert.ok(!JSON.stringify(rows).includes(key));

      const wrong = newAppKey();
      assert.equal((await competitions(key)).status, 200);
      await assertRefused(await competitions(wrong));
      const log = logs.join("\n");
      const lines = logs.map((line) => JSON.parse(line) as Record<string, unknown>);
      assert.deepEqual(
        lines.map((line) => [line["event"], line["status"], line["appCredentialId"]]),
        [
          ["api.response", 200, id],
          ["api.response", 401, undefined],
        ],
      );
      for (const secret of [key, wrong]) assert.ok(!log.includes(secret));

      const list = await command("list");
      assert.equal(list.text, `  ${id}  tester-3  valid  made 2027-01-01, last day 2027-01-31`);
    });

    it("BR-API-020: a refused operation is logged with the key's ID too", async () => {
      const { id, key } = await make("tester-3");
      await request("/me/people", { "Judokisa-App-Key": key });
      const line = JSON.parse(logs[0] ?? "{}") as Record<string, unknown>;
      assert.equal(line["event"], "authz.denied");
      assert.equal(line["reason"], "operation_not_offered");
      assert.equal(line["appCredentialId"], id);
      assert.ok(!logs.join("\n").includes(key));
    });

    it("of two keys made at once with the same label, only one is made", async () => {
      // The first round also makes the app itself.
      for (const label of ["tester-1", "tester-2", "tester-3"]) {
        const made = await Promise.all([1, 2, 3].map(() => command("make", label, "2027-01-31")));
        assert.deepEqual(made.map(({ code }) => code).toSorted(), [0, 1, 1], label);
      }
    });

    it("a label is like tester-1, and two valid keys never share one", async () => {
      const { id } = await make("tester-1");
      assert.equal((await command("make", "Aino Koskinen", "2027-01-31")).code, 1);
      assert.equal((await command("make", "tester-1", "2027-01-31")).code, 1);
      await command("revoke", id);
      await make("tester-1");
      const { rows } = await db.pool().query<Row>("SELECT * FROM app_credentials");
      assert.equal(rows.length, 2);
    });
  });
});
