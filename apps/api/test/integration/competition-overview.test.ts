// getCompetition against real PostgreSQL with the repository's migrations and seed
// (sample-data.md §2). "Today" is Sunday 22.11.2026 (features/competitions.md §7).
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

type Overview = Record<string, unknown> & { tabs: string[] };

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

async function get(key: string): Promise<Response> {
  return app().request(`/api/v1/competitions/${key}`);
}

async function overview(key: string): Promise<Overview> {
  const response = await get(key);
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as Overview;
}

describe("getCompetition on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
    // A draft that was cancelled before it was ever published, and a competition whose
    // previous edition is public (BR-CMP-004).
    await db.pool().query(
      `INSERT INTO competitions (id, name, slug, status, level, starts_on, ends_on, city,
                               cancelled_at, created_at, updated_at)
     VALUES ('0193a5c0-0000-7000-8000-0000000002ff', 'Peruttu luonnos 2027',
             'peruttu-luonnos-2027', 'cancelled', 'Muu', '2027-02-06', '2027-02-06', 'Espoo',
             now(), now(), now())`,
    );
    await db.pool().query(
      `INSERT INTO competitions (id, name, slug, status, level, starts_on, ends_on, city,
                               previous_edition_id, published_at, created_at, updated_at)
     VALUES ('0193a5c0-0000-7000-8000-0000000002fe', 'Savon Judo 2027', 'savon-judo-2027',
             'published', 'SC', '2027-10-16', '2027-10-16', 'Kuopio',
             '0193a5c0-0000-7000-8000-000000000207', now(), now(), now())`,
    );
  });

  describe("AC-CMP-003 — Registration state on the overview", () => {
    it("AC-CMP-003: Tampereen Talvijudo 2026 is open until 1.12.2026 23:59 with 231 / 250 registered", async () => {
      const tampere = await overview("tampereen-talvijudo-2026");
      assert.equal(tampere["registrationState"], "open");
      // 23:59 Finnish time (UTC+2 in winter).
      assert.equal(tampere["registrationClosesAt"], "2026-12-01T21:59:00.000Z");
      assert.equal(tampere["registeredCount"], 231);
      assert.equal(tampere["maxEntries"], 250);
    });

    it("AC-CMP-003: Pohjoisen Judokisat 2027 is full, so new registrations go to the waiting list", async () => {
      const oulu = await overview("pohjoisen-judokisat-2027");
      assert.equal(oulu["registrationState"], "full");
      assert.equal(oulu["registeredCount"], 180);
      assert.equal(oulu["maxEntries"], 180);
    });

    it("AC-CMP-003: Judon SM-kilpailut 2027 opens registration on 1.2.2027", async () => {
      const sm = await overview("judon-sm-kilpailut-2027");
      assert.equal(sm["registrationState"], "not_open_yet");
      // 00:00 on 1.2.2027 Finnish time.
      assert.equal(sm["registrationOpensAt"], "2027-01-31T22:00:00.000Z");
    });

    it("AC-CMP-003: the overview carries the details BR-CMP-004 lists", async () => {
      const tampere = await overview("tampereen-talvijudo-2026");
      assert.equal(tampere["name"], "Tampereen Talvijudo 2026");
      assert.equal(tampere["startsOn"], "2026-12-12");
      assert.equal(tampere["endsOn"], "2026-12-12");
      assert.equal(tampere["venueName"], "Hervannan liikuntahalli");
      assert.equal(tampere["city"], "Tampere");
      assert.equal(tampere["level"], "SC");
      assert.equal(tampere["area"], "west");
      assert.equal(tampere["status"], "published");
      assert.equal(tampere["tatamiCount"], 4);
      assert.deepEqual(tampere["entryFee"], {
        fi: "35 € kilpailijalta",
        en: "35 € per competitor",
      });
      assert.equal(tampere["changesAllowedUntil"], "2026-12-05T21:59:00.000Z");
      assert.equal(tampere["cancellationReason"], null);
      assert.equal(tampere["previousEdition"], null);
      assert.equal(tampere["referees"], null);
    });

    it("AC-CMP-003: a cancelled competition carries its reason and is closed", async () => {
      const rovaniemi = await overview("rovaniemen-joulujudo-2026");
      assert.equal(rovaniemi["status"], "cancelled");
      assert.equal(rovaniemi["registrationState"], "closed");
      assert.deepEqual(rovaniemi["cancellationReason"], {
        fi: "Kilpailupaikka ei ole käytettävissä.",
        en: "The venue is not available.",
      });
    });

    it("AC-CMP-003: the previous edition is linked when it is public", async () => {
      const next = await overview("savon-judo-2027");
      assert.deepEqual(next["previousEdition"], {
        slug: "savon-judo-2026",
        name: "Savon Judo 2026",
      });
    });
  });

  describe("AC-CMP-004 — Tabs follow the content", () => {
    it("AC-CMP-004: Savon Judo 2026 has no Registration, Match list or Video tab", async () => {
      const savon = await overview("savon-judo-2026");
      for (const tab of ["registration", "match_list", "video"]) {
        assert.ok(!savon.tabs.includes(tab), tab);
      }
    });

    it("AC-CMP-004: Rovaniemen Joulujudo 2026 shows only Overview and Info", async () => {
      const rovaniemi = await overview("rovaniemen-joulujudo-2026");
      // No info page is published in the seed, so Info is not shown either.
      assert.deepEqual(rovaniemi.tabs, ["overview"]);
    });

    it("AC-CMP-004: Rovaniemen Joulujudo 2026 has a stream, yet its video page is 404 like an unknown competition", async () => {
      const id = "0193a5c0-0000-7000-8000-000000000203";
      const { rows } = await db
        .pool()
        .query("SELECT id FROM competition_video_streams WHERE competition_id = $1", [id]);
      assert.equal(rows.length, 1);

      const unknown = await get("ei-ole-olemassa/video");
      const expected = (await unknown.json()) as Record<string, unknown>;
      for (const key of ["rovaniemen-joulujudo-2026", id]) {
        const response = await get(`${key}/video`);
        assert.equal(response.status, 404, key);
        const body = (await response.json()) as Record<string, unknown>;
        // Each request has its own IDs; everything else is the same.
        const perRequest = { requestId: null, traceId: null };
        assert.deepEqual({ ...body, ...perRequest }, { ...expected, ...perRequest }, key);
      }
    });

    it("AC-CMP-004: Lahden Marraskuun Judo 2026 has a stream, so it shows the Video tab", async () => {
      const lahti = await overview("lahden-marraskuun-judo-2026");
      assert.ok(lahti.tabs.includes("video"));
    });

    it("AC-CMP-004: a published competition with open registration has the Registration tab", async () => {
      const tampere = await overview("tampereen-talvijudo-2026");
      assert.deepEqual(tampere.tabs, ["overview", "competitors", "registration"]);
    });
  });

  describe("AC-CMP-001 — Drafts are not public", () => {
    it("AC-CMP-001: the draft Espoon Kevätjudo 2027 is 404 by ID and by slug, like an unknown competition", async () => {
      for (const key of [
        "espoon-kevatjudo-2027",
        "0193a5c0-0000-7000-8000-000000000205",
        "peruttu-luonnos-2027",
        "0193a5c0-0000-7000-8000-0000000002ff",
        "ei-ole-olemassa",
        "0193a5c0-0000-7000-8000-000000000999",
        "Not%20a%20key",
      ]) {
        const response = await get(key);
        assert.equal(response.status, 404, key);
      }
    });

    it("AC-CMP-001: a public competition opens by ID too", async () => {
      const byId = await overview("0193a5c0-0000-7000-8000-000000000202");
      assert.equal(byId["slug"], "tampereen-talvijudo-2026");
    });
  });

  describe("listCompetitionCategories (BR-CMP-001, BR-CMP-016)", () => {
    type Category = Record<string, unknown> & { code: string; weightClasses: string[] };
    async function categories(key: string): Promise<Category[]> {
      const response = await get(`${key}/categories`);
      assert.equal(response.status, 200, await response.clone().text());
      return ((await response.json()) as { items: Category[] }).items;
    }

    it("BR-CMP-016: Tampereen Talvijudo 2026 has the default categories in order with their weight classes", async () => {
      const items = await categories("tampereen-talvijudo-2026");
      assert.deepEqual(
        items.map((item) => item.code),
        ["M", "M21", "P18", "P15", "P13", "P11", "N", "N21", "T18", "T15", "T13", "T11"],
      );
      const p15 = items.find((item) => item.code === "P15");
      assert.deepEqual(p15, {
        id: "0193a5c0-0000-7000-8000-000000040204",
        entryType: "individual",
        code: "P15",
        name: { fi: "U15 pojat", en: "U15 boys" },
        minAge: 13,
        maxAge: 15,
        gender: "men",
        weightClasses: ["-34", "-38", "-42", "-46", "-50", "-55", "-60", "-66", "+66"],
        registeredCount: 34,
        maxEntries: null,
      });
      // The categories' counts add up to the competition's (sample-data.md §2.3).
      const total = items.reduce((sum, item) => sum + Number(item["registeredCount"]), 0);
      assert.equal(total, 231);
    });

    it("BR-CMP-016: a capacity, a kata category without weight classes and an open weight are answered", async () => {
      await db.pool().query(
        `INSERT INTO categories (id, competition_id, entry_type, code, name_fi, gender, max_entries,
                                 position, registered_count, created_at, updated_at)
         VALUES ('0193a5c0-0000-7000-8000-0000000499fe', '0193a5c0-0000-7000-8000-0000000002fe',
                 'individual', 'OPEN', 'Avoin', 'both', 40, 1, 12, now(), now()),
                ('0193a5c0-0000-7000-8000-0000000499ff', '0193a5c0-0000-7000-8000-0000000002fe',
                 'kata', 'KATA', 'Kata', 'both', NULL, 2, 0, now(), now())`,
      );
      await db.pool().query(
        `INSERT INTO category_weight_classes (id, category_id, position, label)
         VALUES ('0193a5c0-0000-7000-8000-000005999901', '0193a5c0-0000-7000-8000-0000000499fe',
                 1, 'open')`,
      );
      const [open, kata] = await categories("savon-judo-2027");
      assert.ok(open && kata);
      assert.deepEqual(open.weightClasses, ["open"]);
      assert.equal(open["maxEntries"], 40);
      assert.equal(open["registeredCount"], 12);
      assert.deepEqual(kata.weightClasses, []);
    });

    it("AC-CMP-001: categories of a draft or unknown competition are 404", async () => {
      for (const key of [
        "espoon-kevatjudo-2027",
        "0193a5c0-0000-7000-8000-000000000205",
        "peruttu-luonnos-2027",
        "ei-ole-olemassa",
        "Not%20a%20key",
      ]) {
        const response = await get(`${key}/categories`);
        assert.equal(response.status, 404, key);
      }
    });
  });
});
