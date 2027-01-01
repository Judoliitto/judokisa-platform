// What an outside app reads with a key, and what it never gets (features/open-api.md, slice 8a), against
// real PostgreSQL with the repository's migrations and seed. "Today" is Sunday 22.11.2026, and the
// results of Savon Judo 2026 are published from packages/db/seed/judoshiai/completed.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  uuidv7Generator,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { describeApi } from "../../src/api-description.ts";
import { createApp } from "../../src/app.ts";
import { appKeyHash, newAppKey } from "../../src/app-keys/key.ts";
import { MAX_COMPETITOR_SEARCHES } from "../../src/app-keys/limits.ts";
import { insertPilotCredential } from "../../src/app-keys/repository.ts";
import { readContract } from "../../src/contract-source.ts";
import { importResults } from "../../src/results/import.ts";
import { readResultFiles } from "../../src/results/read-files.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const nextId = uuidv7Generator(clock);

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const SAVON = id(207);
const AINO = id(4004);
const CLASS = `/competitions/${SAVON}/results/t18-57`;
const SEARCH = "/competitors/search";

let key = "";

interface Sent {
  readonly method?: string;
  readonly headers?: Record<string, string>;
  readonly body?: unknown;
}

async function send(path: string, { method = "GET", headers = {}, body }: Sent = {}) {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
    },
    logSink: () => undefined,
  });
  const response = await app.request(`/api/v1${path}`, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, headers: response.headers, text: await response.text() };
}

const withKey = (path: string, sent: Sent = {}) =>
  send(path, { ...sent, headers: { "Judokisa-App-Key": key } });

const search = (q: string) => withKey(SEARCH, { method: "POST", body: { q } });

const codeOf = (text: string) => (JSON.parse(text) as { code?: string }).code;

async function read(path: string): Promise<unknown> {
  const { status, text } = await withKey(path);
  assert.equal(status, 200, text);
  return JSON.parse(text);
}

const showPage = (visible: boolean) =>
  db.pool().query("UPDATE persons SET public_page_visible = $1 WHERE id = $2", [visible, AINO]);

/** An answer without the links to Aino's page. */
function withoutAino(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutAino);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([name, one]) => !(name === "publicPageId" && one === AINO))
      .map(([name, one]) => [name, withoutAino(one)]),
  );
}

async function publishResults(): Promise<void> {
  const folder = join(root, "packages/db/seed/judoshiai/completed");
  const files = await Promise.all(
    (await readdir(folder)).map(
      async (name) => [name, await readFile(join(folder, name))] as const,
    ),
  );
  const received = await readResultFiles(db.pool(), SAVON, new Map(files));
  assert.ok(received?.ok);
  const { outcome } = await importResults(
    {
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
      clock,
      log: createLogger({ sink: () => undefined }),
    },
    {
      competitionId: SAVON,
      results: received.results,
      warnings: received.warnings,
      replaces: null,
      acceptedWarnings: [
        "placements_disagree",
        "unknown_competitor",
        "unfinished_class",
        "date_unreadable",
        "unlinked_competitor",
        "unmatched_class",
        "missing_class",
      ],
      uploadedByAccountId: null,
      via: "local_import",
    },
  );
  assert.equal(outcome, "published");
}

describe("what an app reads with a key", () => {
  before(async () => {
    const transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    await publishResults();
    key = newAppKey();
    const credential = {
      id: nextId(),
      label: "tester-1",
      secretHash: appKeyHash(key),
      expiresAt: new Date("2026-12-31T22:00:00Z"),
    };
    await transactions.write("test.make_key", (tx) =>
      insertPilotCredential(tx, credential, clock.now()),
    );
  });
  beforeEach(async () => {
    await showPage(true);
    await db.pool().query("DELETE FROM app_requests");
  });

  describe("AC-API-009: an app finds a competitor and their history", () => {
    it("AC-API-009: finds Aino Koskinen, and her page has her placements and nothing private", async () => {
      const found = await search("koskinen");
      assert.equal(found.status, 200, found.text);
      const { items } = JSON.parse(found.text) as {
        items: { personId: string; firstName: string; lastName: string }[];
      };
      const aino = items.find((one) => one.firstName === "Aino" && one.lastName === "Koskinen");
      assert.equal(aino?.personId, AINO);

      const page = (await read(`/competitors/${aino.personId}`)) as {
        history: { competition: { name: string }; placement: number | null }[];
      };
      const savon = page.history.find((one) => one.competition.name === "Savon Judo 2026");
      assert.equal(savon?.placement, 1);
      assert.doesNotMatch(JSON.stringify(page), /"[^"]*(?:loss|match|opponent|birth)[^"]*":/i);
    });

    it("BR-API-022: the search has the lower limit, and the key can still read other things", async () => {
      for (let n = 1; n <= MAX_COMPETITOR_SEARCHES; n++) {
        assert.equal((await search("koskinen")).status, 200, `search ${String(n)}`);
      }
      const refused = await search("koskinen");
      assert.equal(refused.status, 429);
      assert.equal(codeOf(refused.text), "rate_limited");
      assert.equal(refused.headers.get("retry-after"), "300");
      assert.equal((await withKey(CLASS)).status, 200);
    });

    it("the site still searches without a key, and pages of other sites can't", async () => {
      const visitor = await send(SEARCH, { method: "POST", body: { q: "koskinen" } });
      assert.equal(visitor.status, 200);
      assert.equal(visitor.text, (await search("koskinen")).text);
      assert.equal(visitor.headers.get("access-control-allow-origin"), null);
      // The question a browser asks first, because the body is JSON.
      const preflight = await send(SEARCH, {
        method: "OPTIONS",
        headers: { origin: "https://example.com", "access-control-request-method": "POST" },
      });
      assert.equal(preflight.headers.get("access-control-allow-origin"), null);
    });
  });

  describe("AC-API-020: an app reads matches and brackets", () => {
    it("AC-API-020: gets the same class as Judokisa's own page, and other sites' pages can't read it", async () => {
      const app = await withKey(CLASS);
      const site = await send(CLASS);
      assert.equal(app.status, 200, app.text);
      assert.equal(app.text, site.text);
      const answer = JSON.parse(app.text) as {
        matches: unknown[];
        structure: { kind: string };
      };
      assert.ok(answer.matches.length > 0);
      assert.notEqual(answer.structure.kind, "unknown");
      assert.equal(app.headers.get("cache-control"), "private, max-age=5");

      const otherSite = await send(CLASS, { headers: { origin: "https://example.com" } });
      assert.equal(otherSite.status, 200);
      assert.equal(otherSite.headers.get("access-control-allow-origin"), null);
      assert.equal(app.headers.get("access-control-allow-origin"), null);
    });

    it("BR-API-029: without published results there is no class to read", async () => {
      const { status, text } = await withKey(`/competitions/${id(204)}/results/t18-57`);
      assert.equal(status, 404);
      assert.equal(codeOf(text), "not_found");
    });
  });

  describe("AC-API-021: a hidden profile is hidden from apps", () => {
    it("AC-API-021: no page, not found by search, and a name without a link", async () => {
      await showPage(false);
      const page = await withKey(`/competitors/${AINO}`);
      assert.equal(page.status, 404);
      assert.equal(codeOf(page.text), "not_found");

      const found = await search("koskinen");
      assert.equal(found.status, 200);
      assert.ok(!found.text.includes(AINO));
      assert.ok(!found.text.includes('"Aino"'));

      const results = await withKey(`/competitions/${SAVON}/results`);
      assert.ok(results.text.includes("Aino Koskinen"));
      assert.ok(!results.text.includes(AINO));
    });

    /** Every offered operation, asked about Savon Judo 2026 or Aino. */
    const READS: Record<string, string> = {
      getApiDescription: "/openapi.json",
      listCompetitions: "/competitions",
      getCompetition: `/competitions/${SAVON}`,
      listCompetitionCategories: `/competitions/${SAVON}/categories`,
      getCompetitionVideo: `/competitions/${SAVON}/video`,
      listPublicCompetitors: `/competitions/${SAVON}/competitors`,
      listCompetitionResults: `/competitions/${SAVON}/results`,
      getClassResults: CLASS,
      getClubMedals: `/competitions/${SAVON}/club-medals`,
      listClubs: "/clubs",
      getCompetitorPage: `/competitors/${AINO}`,
      searchCompetitors: SEARCH,
    };

    it("BR-API-030: no offered operation gives the ID of a hidden page, and only the link is left out", async () => {
      const { paths } = describeApi(readContract(), routes);
      const offered = Object.values(paths).flatMap((item) =>
        Object.values(item).flatMap((one) => {
          const { operationId } = one as { operationId?: string };
          return operationId ? [operationId] : [];
        }),
      );
      assert.deepEqual(offered.toSorted(), Object.keys(READS).sort());

      const ask = (operation: string) =>
        operation === "searchCompetitors" ? search("koskinen") : withKey(READS[operation] ?? "");
      // The description has made-up examples with her ID, the same for everyone.
      const operations = offered.filter((one) => one !== "getApiDescription");
      const shown = new Map<string, string>();
      for (const one of operations) {
        const { status, text } = await ask(one);
        assert.equal(status, 200, `${one}: ${text}`);
        shown.set(one, text);
      }
      const linking = operations.filter((one) => shown.get(one)?.includes(AINO));
      assert.deepEqual(linking.toSorted(), [
        "getClassResults",
        "listCompetitionResults",
        "listPublicCompetitors",
        "searchCompetitors",
      ]);

      await showPage(false);
      for (const one of operations) {
        const { text } = await ask(one);
        assert.ok(!text.includes(AINO), one);
        if (one === "getCompetitorPage" || one === "searchCompetitors") continue;
        assert.deepEqual(JSON.parse(text), withoutAino(JSON.parse(shown.get(one) ?? "")), one);
      }
    });
  });

  it("BR-API-011: private records and the competition search aren't offered", async () => {
    const { paths } = describeApi(readContract(), routes);
    assert.equal(paths["/persons/{personId}/record"], undefined);
    assert.equal(paths["/competitions/search"], undefined);
    for (const refused of [
      await withKey(`/persons/${AINO}/record`),
      await withKey("/competitions/search", { method: "POST", body: { q: "savon" } }),
    ]) {
      assert.equal(refused.status, 403);
      assert.equal(codeOf(refused.text), "operation_not_offered");
    }
  });
});
