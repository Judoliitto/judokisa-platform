// The public club list against real PostgreSQL with the repository's migrations and seed
// (appendix-clubs.md). Requests carry no credential: a visitor.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { deferredCompetitionIntegrations } from "../../src/competitions/deferred-integrations.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const dbPackage = join(repositoryRoot, "packages", "db");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

interface Item {
  id: string;
  name: string;
  country: string;
  status: string;
}
interface Page {
  items: Item[];
  nextCursor: string | null;
}

function app() {
  return createApp({
    routes,
    services: {
      ...deferredCompetitionIntegrations,
      clock,
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
    },
    logSink: () => undefined,
  });
}

async function list(query = ""): Promise<Page> {
  const response = await app().request(`/api/v1/clubs${query}`);
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as Page;
}

async function listAll(limit: number): Promise<Item[]> {
  const items: Item[] = [];
  let cursor: string | null = null;
  do {
    const page: Page = await list(`?limit=${String(limit)}${cursor ? `&cursor=${cursor}` : ""}`);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== null && items.length <= 1000);
  return items;
}

const names = (items: Item[]) => items.map((item) => item.name);

describe("listClubs on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
  });

  it('AC-CLB-001: a visitor searching "Tampere" sees Tampereen Judo with its country', async () => {
    const page = await list("?q=Tampere");
    const tampere = page.items.find((item) => item.name === "Tampereen Judo");
    assert.equal(tampere?.country, "FI");
  });

  it("AC-CLB-001: the list holds no representative or member of a club", async () => {
    for (const item of (await list("?q=Tampere")).items) {
      assert.deepEqual(Object.keys(item).sort(), ["country", "id", "name", "status"]);
    }
  });

  it("AC-CLB-001: every pre-loaded club is listed once, in Finnish alphabetical order", async () => {
    const clubs = await listAll(33);
    assert.equal(clubs.length, 140);
    assert.equal(new Set(clubs.map((club) => club.id)).size, 140);
    assert.equal(names(clubs).at(-1), "Ålands Judoklubb");
    assert.deepEqual(names(clubs), names((await list("?limit=200")).items));
  });

  it("AC-CLB-001: pending clubs only when asked for, merged clubs never (BR-CLB-001)", async () => {
    // Made-up states of pre-loaded clubs, changed in this throw-away database only.
    await db.pool().query("UPDATE clubs SET status = 'pending' WHERE display_name = 'Akagi'");
    await db.pool().query("UPDATE clubs SET status = 'merged' WHERE display_name = 'Konjo'");
    assert.deepEqual(names((await list("?q=akagi")).items), []);
    const pending = (await list("?q=akagi&includePending=true")).items;
    assert.deepEqual(
      pending.map((item) => [item.name, item.status]),
      [["Akagi", "pending"]],
    );
    assert.deepEqual(names((await list("?q=konjo&includePending=true")).items), []);
  });

  it("AC-CLB-001: search ignores case and accents, and country filters", async () => {
    assert.deepEqual(names((await list("?q=SEINAJOEN")).items), ["Seinäjoen JS"]);
    assert.equal((await list("?country=SE")).items.length, 0);
  });
});
