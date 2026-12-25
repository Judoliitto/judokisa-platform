// searchCompetitors and searchCompetitions against real PostgreSQL with the repository's
// migrations and seed (sample-data.md). "Today" is Sunday 22.11.2026.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const dbPackage = join(repositoryRoot, "packages", "db");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const logs: string[] = [];

const IIDA = "0193a5c0-0000-7000-8000-000000004002";
const AINO = "0193a5c0-0000-7000-8000-000000004004";

interface Competitors {
  items: {
    personId: string;
    firstName: string;
    lastName: string;
    avatar: string | null;
    avatarBelt: string | null;
    clubs: { id: string; name: string }[];
  }[];
  hasMore: boolean;
}
interface Competitions {
  upcoming: { name: string }[];
  past: { name: string }[];
  hasMore: boolean;
}

function post(path: string, body: unknown): Promise<Response> {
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
  return Promise.resolve(
    app.request(`/api/v1/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

async function found<T>(path: string, q: string): Promise<T> {
  const response = await post(path, { q });
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return (await response.json()) as T;
}

const competitors = (q: string) => found<Competitors>("competitors/search", q);
const names = async (q: string) =>
  (await competitors(q)).items.map((item) => `${item.firstName} ${item.lastName}`);

const hide = (id: string, visible: boolean) =>
  db.pool().query("UPDATE persons SET public_page_visible = $1 WHERE id = $2", [visible, id]);

describe("Haku's searches on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
  });

  describe("AC-REC-011 — Searching for a competitor", () => {
    it("AC-REC-011: finds Aino Koskinen by the starts of her names, with club and page", async () => {
      const answer = await competitors("koski ai");
      assert.equal(answer.hasMore, false);
      const aino = answer.items.find((item) => item.personId === AINO);
      assert.ok(aino);
      assert.deepEqual(
        { ...aino, clubs: aino.clubs.map((club) => club.name) },
        {
          personId: AINO,
          firstName: "Aino",
          lastName: "Koskinen",
          avatar: null,
          avatarBelt: null,
          clubs: ["Seinäjoen JS"],
        },
      );
      assert.ok((await names("KOSKINEN AINO")).includes("Aino Koskinen"));
      assert.ok(!(await names("oskinen aino")).includes("Aino Koskinen"), "not inside a name");
    });

    it("AC-REC-007: gives the chosen avatar and the belt of the grade, never the grade", async () => {
      const set = (column: "profile_picture_key" | "judo_grade", value: string | null) =>
        db.pool().query(`UPDATE persons SET ${column} = $1 WHERE id = $2`, [value, AINO]);
      const aino = async () =>
        (await competitors("koskinen aino")).items.find((item) => item.personId === AINO);

      await set("profile_picture_key", "avatar:fox");
      const chosen = await aino();
      assert.deepEqual([chosen?.avatar, chosen?.avatarBelt], ["fox", "brown"]);
      assert.deepEqual(Object.keys(chosen ?? {}), [
        "personId",
        "firstName",
        "lastName",
        "avatar",
        "avatarBelt",
        "clubs",
      ]);
      await set("judo_grade", "dan1");
      assert.equal((await aino())?.avatarBelt, "black");
      await set("judo_grade", null);
      assert.equal((await aino())?.avatarBelt, "white");
      await set("judo_grade", "kyu1");
      await set("profile_picture_key", null);
      assert.equal((await aino())?.avatarBelt, null);
    });

    it("AC-REC-011: does not find a person who has never competed", async () => {
      assert.ok(!(await names("Koskinen")).includes("Tiina Koskinen"));
      assert.deepEqual(await names("tiina koskinen"), []);
    });

    it("AC-REC-011: does not find a hidden page", async () => {
      assert.ok((await names("iida lehtinen")).includes("Iida Lehtinen"));
      await hide(IIDA, false);
      try {
        assert.ok(!(await names("Iida")).includes("Iida Lehtinen"));
        assert.deepEqual(await names("iida lehtinen"), []);
      } finally {
        await hide(IIDA, true);
      }
    });

    it("AC-REC-011: shows 20 in alphabetical order and says that there are more", async () => {
      const answer = await competitors("vil");
      assert.equal(answer.items.length, 20);
      assert.equal(answer.hasMore, true);
      const last = answer.items.map((item) => item.lastName);
      assert.deepEqual(
        last,
        [...last].sort((a, b) => a.localeCompare(b, "fi")),
      );
    });

    it("Q158: ignores accents and takes each part of a double name", async () => {
      const long = "Maximilian-Alexander Kuusikoski-Hämäläinen";
      assert.deepEqual(await names("alexander hamalainen"), [long]);
      assert.deepEqual(await names("kuusikoski-häm"), [long]);
    });

    it("AC-REC-011: refuses fewer than 3 letters, too long and malformed text with 422", async () => {
      for (const body of [
        { q: "ai" },
        { q: " a i " },
        { q: "a-i" },
        { q: "" },
        { q: "k".repeat(101) },
        { q: 123 },
        { q: "koski\u0000" },
        { q: "koski", limit: 100 },
        {},
      ]) {
        const response = await post("competitors/search", body);
        assert.equal(response.status, 422, JSON.stringify(body));
      }
    });

    it("AC-REC-011: the search text is in no log line", async () => {
      logs.length = 0;
      await competitors("koski ai");
      await found("competitions/search", "koski");
      await post("competitors/search", { q: "zq" });
      await post("competitors/search", { q: "koski", extra: "koski" });
      assert.ok(logs.length >= 4, "the requests are logged");
      assert.doesNotMatch(logs.join("\n"), /koski|"zq|aino|Koskinen/i);
    });
  });

  describe("searchCompetitions (BR-REC-011)", () => {
    const competitions = (q: string) => found<Competitions>("competitions/search", q);

    it("finds public competitions by name or town, upcoming and past", async () => {
      const town = await competitions("tampere");
      assert.ok(town.upcoming.some((item) => item.name === "Tampereen Talvijudo 2026"));
      const past = await competitions("savon");
      assert.deepEqual(
        past.past.map((item) => item.name),
        ["Savon Judo 2026", "Savon Judo 2025"],
      );
      assert.equal(past.hasMore, false);
    });

    it("finds a town typed with decomposed letters", async () => {
      const composed = await competitions("seinäjoki");
      assert.ok(composed.upcoming.length + composed.past.length > 0);
      assert.deepEqual(await competitions("seinäjoki".normalize("NFD")), composed);
    });

    it("refuses an empty or too long text with 422", async () => {
      for (const q of ["", "   ", "k".repeat(101)]) {
        assert.equal((await post("competitions/search", { q })).status, 422, q);
      }
    });
  });
});
