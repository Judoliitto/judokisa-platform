// The competitions a signed-in manager manages, against real PostgreSQL with the repository's
// migrations and seed (sample-data.md §1–2), signed in as seeded personas through the local
// identity service (slice 2). "Today" is Sunday 22.11.2026 (features/competitions.md §7).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "..", "..", "..", "..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const LEENA = "0193a5c0-0000-7000-8000-000000004106"; // Competition Manager of Espoon Kevätjudo 2027
const HEIDI = "0193a5c0-0000-7000-8000-000000004110"; // Competition Responsible of Espoon Kevätjudo 2027
const ADMIN = "0193a5c0-0000-7000-8000-000000004108"; // Administrator
const SANNA = "0193a5c0-0000-7000-8000-000000004100"; // no competition role
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";

interface Item {
  id: string;
  slug: string;
  name: string;
  status: string;
  registrationState: string;
}
interface Page {
  items: Item[];
  nextCursor: string | null;
}

let identity: LocalIdentity;
function app() {
  return createApp({
    routes,
    services: { clock, db: db.pool(), identity },
    logSink: () => undefined,
  });
}
async function tokenFor(accountId: string): Promise<string> {
  return (await identity.signIn(accountId)).accessToken;
}
async function get(path: string, token?: string): Promise<Response> {
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  return app().request(`/api/v1${path}`, { headers });
}
async function managed(token: string, query = ""): Promise<Page> {
  const response = await get(`/manage/competitions${query}`, token);
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return (await response.json()) as Page;
}
const names = (page: Page) => page.items.map((item) => item.name);

describe("listManagedCompetitions on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, runner);
  });

  describe("AC-CMP-001 — Drafts are not public", () => {
    it("AC-CMP-001: Leena Virtanen sees the draft Espoon Kevätjudo 2027 among her managed competitions", async () => {
      const page = await managed(await tokenFor(LEENA));
      assert.deepEqual(names(page), ["Espoon Kevätjudo 2027"]);
      const [espoo] = page.items;
      assert.ok(espoo);
      assert.equal(espoo.id, ESPOO);
      assert.equal(espoo.status, "draft");
      assert.equal(espoo.registrationState, "closed");
      assert.equal(page.nextCursor, null);
    });

    it("AC-CMP-001: signed in as Leena, the public calendar and the competition page still hide it", async () => {
      const token = await tokenFor(LEENA);
      const calendar = (await (await get("/competitions?limit=200", token)).json()) as Page;
      assert.ok(!names(calendar).includes("Espoon Kevätjudo 2027"));
      for (const key of [ESPOO, "espoon-kevatjudo-2027"]) {
        assert.equal((await get(`/competitions/${key}`, token)).status, 404);
      }
    });

    it("AC-CMP-001: a visitor who is not signed in cannot list managed competitions", async () => {
      const response = await get("/manage/competitions");
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("content-type"), "application/problem+json");
    });
  });

  it("the list holds only competitions on whose staff the caller holds a role", async () => {
    // Heidi is Competition Responsible of the same draft only.
    assert.deepEqual(names(await managed(await tokenFor(HEIDI))), ["Espoon Kevätjudo 2027"]);
  });

  it("a signed-in caller who manages no competition gets 404", async () => {
    const response = await get("/manage/competitions", await tokenFor(SANNA));
    assert.equal(response.status, 404);
  });

  it("an Administrator lists every competition, drafts and public ones alike", async () => {
    const token = await tokenFor(ADMIN);
    const upcoming = await managed(token, "?limit=200");
    assert.ok(names(upcoming).includes("Espoon Kevätjudo 2027"));
    assert.ok(names(upcoming).includes("Tampereen Talvijudo 2026"));
    const drafts = await managed(token, "?status=draft&limit=200");
    assert.ok(drafts.items.length > 0);
    assert.ok(drafts.items.every((item) => item.status === "draft"));
    assert.deepEqual(names(await managed(token, "?when=past")), ["Savon Judo 2026"]);
  });

  it("filters by status and refuses an unknown one", async () => {
    const token = await tokenFor(LEENA);
    assert.deepEqual(names(await managed(token, "?status=draft")), ["Espoon Kevätjudo 2027"]);
    assert.deepEqual(names(await managed(token, "?status=published")), []);
    assert.equal((await get("/manage/competitions?status=open", token)).status, 400);
  });
});
