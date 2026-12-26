// The public calendar against real PostgreSQL with the repository's migrations and seed
// (sample-data.md §2). "Today" is Sunday 22.11.2026 (features/competitions.md §7).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const dbPackage = join(repositoryRoot, "packages", "db");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

interface Item {
  id: string;
  name: string;
  status: string;
  registrationState: string;
  [field: string]: unknown;
}
interface Page {
  items: Item[];
  nextCursor: string | null;
}

function app() {
  return createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
    },
    logSink: () => undefined,
  });
}

async function list(query = ""): Promise<Page> {
  const response = await app().request(`/api/v1/competitions${query}`);
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as Page;
}

const names = (page: Page) => page.items.map((item) => item.name);

describe("listCompetitions on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
    // A draft that was cancelled before it was ever published (AC-CMP-014's last case).
    await db.pool().query(
      `INSERT INTO competitions (id, name, slug, status, level, starts_on, ends_on, city,
                               cancelled_at, created_at, updated_at)
     VALUES ('0193a5c0-0000-7000-8000-0000000002ff', 'Peruttu luonnos 2027',
             'peruttu-luonnos-2027', 'cancelled', 'Muu', '2027-02-06', '2027-02-06', 'Espoo',
             now(), now(), now())`,
    );
  });

  describe("AC-CMP-001 — Drafts are not public", () => {
    it("AC-CMP-001: the upcoming list does not contain the draft Espoon Kevätjudo 2027", async () => {
      const upcoming = await list();
      assert.ok(!names(upcoming).includes("Espoon Kevätjudo 2027"));
      const searched = await list("?q=espoon");
      assert.deepEqual(names(searched), []);
    });

    it("AC-CMP-001: no list holds a draft or a draft that was cancelled", async () => {
      const all = [
        ...(await list("?limit=200")).items,
        ...(await list("?when=past&limit=200")).items,
      ];
      assert.ok(all.length > 0);
      for (const item of all) {
        assert.ok(["published", "cancelled", "completed"].includes(item.status), item.name);
      }
      assert.ok(!all.some((item) => item.name === "Peruttu luonnos 2027"));
      assert.ok(!all.some((item) => item.name === "Espoon Kevätjudo 2027"));
    });
  });

  describe("AC-CMP-002 — Upcoming and past lists", () => {
    it("AC-CMP-002: the upcoming list starts with Lahti, Tampere and the cancelled Rovaniemi", async () => {
      const upcoming = await list();
      assert.deepEqual(names(upcoming), [
        "Lahden Marraskuun Judo 2026",
        "Tampereen Talvijudo 2026",
        "Rovaniemen Joulujudo 2026",
        "Pohjoisen Judokisat 2027",
        "Judon SM-kilpailut 2027",
        "Vantaan Kesäjudo 2027",
        "Aurajoen Judo Open 2027 (testi: jonosta käsin)",
        "Porvoon Jokijudo 2027",
      ]);
      assert.equal(upcoming.items[2]?.status, "cancelled");
      assert.equal(upcoming.nextCursor, null);
    });

    it("AC-CMP-002: Savon Judo 2026 is in the past list", async () => {
      const past = await list("?when=past");
      // Newest first. Turun Syysjudo 2026 is the demo of results (sample-data.md §2.8), and those
      // before it are Aino's record (§6).
      assert.deepEqual(names(past), [
        "Savon Judo 2026",
        "Turun Syysjudo 2026",
        "Espoon Kevätjudo 2026",
        "Savon Judo 2025",
        "Pohjanmaan Kevätjudo 2025",
        "Tampereen Talvijudo 2024",
        "Vaasan Syysjudo 2024",
        "Pohjanmaan Kevätjudo 2024",
      ]);
      assert.equal(past.items[0]?.status, "completed");
    });

    it("AC-CMP-002: the month filter 2027-04 shows only Judon SM-kilpailut 2027", async () => {
      assert.deepEqual(names(await list("?month=2027-04")), ["Judon SM-kilpailut 2027"]);
    });

    it('AC-CMP-002: searching "pohjoisen" finds Pohjoisen Judokisat 2027', async () => {
      assert.deepEqual(names(await list("?q=pohjoisen")), ["Pohjoisen Judokisat 2027"]);
    });

    it("AC-CMP-002: search ignores case and accents and also matches the city", async () => {
      assert.deepEqual(names(await list("?q=SEINAJOKI")), ["Judon SM-kilpailut 2027"]);
      assert.deepEqual(names(await list("?q=TALVIJUDO")), ["Tampereen Talvijudo 2026"]);
    });

    it("AC-CMP-002: the level filter keeps one level", async () => {
      assert.deepEqual(names(await list("?level=SC")), ["Tampereen Talvijudo 2026"]);
      assert.deepEqual(names(await list("?when=past&level=SC")), ["Savon Judo 2026"]);
    });

    it("AC-CMP-002: the first 10, then the rest through the cursor, without gaps or repeats", async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page: Page = await list(`?limit=2${cursor ? `&cursor=${cursor}` : ""}`);
        seen.push(...names(page));
        cursor = page.nextCursor;
        pages += 1;
      } while (cursor !== null && pages < 10);
      assert.deepEqual(seen, names(await list()));
      assert.equal(pages, 4);
    });

    it("AC-CMP-002: a crafted cursor with a date that does not exist, or a bad ID, is a 400", async () => {
      const craft = (startsOn: string, name: string, id: string) =>
        Buffer.from(
          JSON.stringify(["upcoming", startsOn, name, id, clock.now().getTime()]),
        ).toString("base64url");
      const id = "0193a5c0-0000-7000-8000-000000000202";
      for (const cursor of [
        craft("2026-02-30", "Tampereen Talvijudo 2026", id),
        craft("2026-13-01", "Tampereen Talvijudo 2026", id),
        craft("2026-12-12", "Tampereen Talvijudo 2026", "-".repeat(36)),
        craft("2026-12-12", "Tampereen Talvijudo 2026", "00000000-0000-4000-8000-000000000000"),
        craft("2026-12-12", "Tampereen\u0000Talvijudo", id),
      ]) {
        const response = await app().request(`/api/v1/competitions?cursor=${cursor}`);
        assert.equal(response.status, 400, cursor);
      }
    });

    it("AC-CMP-002: combined filters return only public card fields", async () => {
      const page = await list("?area=west&level=SC&month=2026-12&q=tampere&limit=1");
      assert.deepEqual(page, {
        items: [
          {
            id: "0193a5c0-0000-7000-8000-000000000202",
            slug: "tampereen-talvijudo-2026",
            name: "Tampereen Talvijudo 2026",
            status: "published",
            level: "SC",
            area: "west",
            city: "Tampere",
            startsOn: "2026-12-12",
            endsOn: "2026-12-12",
            registrationState: "open",
            registrationOpensAt: null,
            registrationClosesAt: "2026-12-01T21:59:00.000Z",
          },
        ],
        nextCursor: null,
      });
    });

    it("AC-CMP-002: each card carries its registration state", async () => {
      const byName = new Map((await list()).items.map((item) => [item.name, item]));
      assert.equal(byName.get("Lahden Marraskuun Judo 2026")?.registrationState, "closed");
      assert.equal(byName.get("Tampereen Talvijudo 2026")?.registrationState, "open");
      assert.equal(
        byName.get("Tampereen Talvijudo 2026")?.registrationClosesAt,
        "2026-12-01T21:59:00.000Z",
      );
      assert.equal(byName.get("Rovaniemen Joulujudo 2026")?.registrationState, "closed");
      assert.equal(byName.get("Pohjoisen Judokisat 2027")?.registrationState, "full");
      assert.equal(byName.get("Judon SM-kilpailut 2027")?.registrationState, "not_open_yet");
      assert.equal(byName.get("Vantaan Kesäjudo 2027")?.registrationState, "open");
      assert.equal(byName.get("Tampereen Talvijudo 2026")?.city, "Tampere");
      assert.equal(byName.get("Tampereen Talvijudo 2026")?.level, "SC");
    });

    it("AC-CMP-002: a malformed filter is a 400", async () => {
      for (const query of ["?month=2027-4", "?when=soon", "?level=XX", "?limit=0", "?cursor=abc"]) {
        const response = await app().request(`/api/v1/competitions${query}`);
        assert.equal(response.status, 400, query);
      }
    });
  });
});

describe("getCompetitionVideo on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
  });

  it("AC-PRV-008: Lahden Marraskuun Judo 2026 has tatami 1's stream as a youtube-nocookie.com player", async () => {
    const response = await app().request("/api/v1/competitions/lahden-marraskuun-judo-2026/video");
    assert.equal(response.status, 200, await response.clone().text());
    assert.deepEqual(await response.json(), {
      competitionId: "0193a5c0-0000-7000-8000-000000000201",
      competitionName: "Lahden Marraskuun Judo 2026",
      layout: "grid",
      streams: [
        {
          tatamiNumber: 1,
          provider: "youtube",
          embedUrl: "https://www.youtube-nocookie.com/embed/P2Rsiwl2RYE",
        },
      ],
      blocks: [],
    });
  });

  it("finds the competition by its ID too", async () => {
    const response = await app().request(
      "/api/v1/competitions/0193a5c0-0000-7000-8000-000000000201/video",
    );
    assert.equal(response.status, 200);
  });

  it("a public competition without streams has an empty list", async () => {
    const response = await app().request("/api/v1/competitions/tampereen-talvijudo-2026/video");
    assert.equal(response.status, 200);
    const body = (await response.json()) as { streams: unknown[] };
    assert.deepEqual(body.streams, []);
  });

  it("a draft or unknown competition is a 404 (BR-CMP-001)", async () => {
    for (const key of ["espoon-kevatjudo-2027", "no-such-competition"]) {
      const response = await app().request(`/api/v1/competitions/${key}/video`);
      assert.equal(response.status, 404, key);
    }
  });
});
