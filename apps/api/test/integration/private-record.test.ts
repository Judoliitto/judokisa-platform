// getCompetitorRecord against real PostgreSQL with the repository's migrations and seed, signed in
// for real, so that the caller's rights come from the database (sample-data.md §5 and §6). "Today"
// is Sunday 22.11.2026 unless a test sets it.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import type { components } from "../../../../packages/api-client/src/schema.ts";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";
import {
  DELEGATION_STATUSES,
  insertDelegation,
  setDelegationStatus,
  type DelegationStatus,
} from "../delegation-rows.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

type Schemas = components["schemas"];

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(TODAY);
let identity: LocalIdentity;
const logs: string[] = [];

const id = (tail: number) => `0193a5c0-0000-7000-8000-${String(tail).padStart(12, "0")}`;
const people = {
  sanna: 4000,
  mikko: 4003,
  aino: 4004,
  leena: 4006,
  kaisa: 4008,
  ville: 4011,
  tiina: 4013,
  kasper: 4023,
  lauri: 4024,
  marjut: 4038,
  milla: 4045,
  pinja: 4046,
  ronja: 4047,
} as const;
type Name = keyof typeof people;
const person = (name: Name) => id(people[name]);
const account = (name: Name) => id(name === "marjut" ? 4117 : people[name] + 100);
const UNKNOWN = id(9999);
const TIINAS_REQUEST = id(4602);
const SEINAJOEN_JS = id(1109);
const SAVON = "savon-judo-2026";

const TABLES = [
  "persons",
  "accounts",
  "federation_roles",
  "club_memberships",
  "person_club_blocks",
  "delegations",
  "matches",
  "placements",
];

const query = (sql: string, values: unknown[] = []) =>
  db.pool().query<Record<string, unknown>>(sql, values);

async function send(caller: Name | null, method: string, path: string, ifMatch?: string) {
  const pool = db.pool();
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: pool,
      identity,
      transactions: createTransactionRunner(pool),
    },
    logSink: (line) => logs.push(line),
  });
  // Signing in moves the test clock.
  const now = clock.now();
  const session = caller && (await identity.signInAccount(account(caller)));
  clock.set(now);
  const response = await app.request(`/api/v1${path}`, {
    method,
    headers: {
      ...(session && { authorization: `Bearer ${session.accessToken}` }),
      ...(ifMatch && { "if-match": ifMatch }),
    },
  });
  const headers = Object.fromEntries(response.headers);
  const requestId = headers["x-request-id"] ?? "";
  delete headers["x-request-id"];
  assert.ok(requestId);
  const text = (await response.text()).replaceAll(requestId, "<request>");
  return { status: response.status, headers, text };
}

const get = (caller: Name | null, personId: string) =>
  send(caller, "GET", `/persons/${personId}/record`);
const status = async (caller: Name | null, subject: Name) =>
  (await get(caller, person(subject))).status;

async function record(caller: Name, subject: Name): Promise<Schemas["CompetitorRecord"]> {
  const { status, headers, text } = await get(caller, person(subject));
  assert.equal(status, 200, text);
  assert.equal(headers["cache-control"], "private, no-store");
  return JSON.parse(text) as Schemas["CompetitorRecord"];
}

const setVisible = (name: Name, visible: boolean | null) =>
  query("UPDATE persons SET public_page_visible = $2 WHERE id = $1", [person(name), visible]);

let nextId = 0;
const newId = () => id(990_000 + nextId++);

async function addCategory(slug: string, entryType: string, code: string): Promise<string> {
  const category = newId();
  await query(
    `INSERT INTO categories (id, competition_id, entry_type, code, name_fi, gender, position,
                             created_at, updated_at)
     SELECT $1, id, $3, $4, $4, 'mixed', 99, now(), now() FROM competitions WHERE slug = $2`,
    [category, slug, entryType, code],
  );
  return category;
}

describe("getCompetitorRecord on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, runner);
    // Tiina has no date of birth in the seed, and can't use the service before entering one.
    await query("UPDATE persons SET date_of_birth = '1985-03-01' WHERE id = $1", [person("tiina")]);
    for (const name of ["kasper", "lauri"] as const) {
      await query(`INSERT INTO local_identities (id, email) VALUES ($1, $2)`, [
        account(name),
        `${name}.login@example.com`,
      ]);
      await query(
        `INSERT INTO accounts (id, person_id, local_subject, status)
         VALUES ($1, $2, $1, 'active')`,
        [account(name), person(name)],
      );
    }
    await snapshotTables(db.pool(), TABLES);
  });

  beforeEach(async () => {
    clock.set(TODAY);
    logs.length = 0;
    await restoreTables(db.pool(), TABLES);
  });

  describe("AC-REC-004 — Private record shows the whole career", () => {
    it("AC-REC-004: Aino's figures, competitions and all 23 matches", async () => {
      const body = await record("aino", "aino");
      assert.deepEqual(body.person, {
        id: person("aino"),
        firstName: "Aino",
        lastName: "Koskinen",
        avatar: null,
        avatarBelt: null,
        clubs: [{ id: SEINAJOEN_JS, name: "Seinäjoen JS" }],
      });
      assert.equal(body.publicPage, "visible");
      assert.equal(body.achievements.competitions, 7);
      assert.deepEqual(body.totals, { wins: 17, losses: 6, winPercentage: 74 });
      assert.deepEqual(
        body.history.map((row) => [row.competition.name, row.placement, row.wins, row.losses]),
        [
          ["Savon Judo 2026", 1, 3, 0],
          ["Espoon Kevätjudo 2026", 3, 2, 1],
          ["Savon Judo 2025", 2, 3, 1],
          ["Pohjanmaan Kevätjudo 2025", 5, 1, 2],
          ["Tampereen Talvijudo 2024", 1, 4, 0],
          ["Vaasan Syysjudo 2024", 3, 2, 1],
          ["Pohjanmaan Kevätjudo 2024", 2, 2, 1],
        ],
      );
      assert.equal(body.matches.length, 23);
      const of = (name: string, date: string) => {
        const match = body.matches.find((m) => m.opponent.name === name && m.date === date);
        assert.ok(match, `${name} ${date}`);
        return match;
      };
      const loss = of("Ronja Saarinen", "2026-03-14");
      assert.deepEqual(
        [loss.result, loss.winningScore, loss.opponent.club, loss.round],
        ["loss", "ippon", "JS Sakura, Kuopio", "semi_final"],
      );
      const old = of("Emilia Granholm", "2024-03-09");
      assert.deepEqual([old.result, old.winningScore, old.techniqueType], ["win", "ippon", null]);
      const other = of("Pinja Kallio", "2025-04-12");
      assert.deepEqual([other.winningScore, other.otherReason], ["other", "hansoku_make"]);
      assert.equal(of("Milla Hyvönen", "2026-10-17").techniqueType, "hold");
    });

    it("BR-REC-005: a match without score data or round says so with null and not_available", async () => {
      await query(
        `UPDATE matches SET round = NULL, win_reason = NULL, technique_type = NULL,
                contestant1_ippon = NULL, contestant1_waza_ari = NULL, contestant1_yuko = NULL,
                contestant2_ippon = NULL, contestant2_waza_ari = NULL, contestant2_yuko = NULL
          WHERE id = $1`,
        [id(60001)],
      );
      const match = (await record("aino", "aino")).matches.find((m) => m.id === id(60001));
      assert.ok(match);
      assert.deepEqual(
        [match.result, match.round, match.winningScore, match.otherReason, match.techniqueType],
        ["win", null, "not_available", null, null],
      );
    });

    it("AC-REC-007: the chosen avatar has the belt of the grade, now and after it changes", async () => {
      const set = (column: "profile_picture_key" | "judo_grade", value: string | null) =>
        query(`UPDATE persons SET ${column} = $2 WHERE id = $1`, [person("aino"), value]);
      const shown = async () => {
        const { avatar, avatarBelt } = (await record("aino", "aino")).person;
        return [avatar, avatarBelt];
      };

      await set("profile_picture_key", "avatar:fox");
      assert.deepEqual(await shown(), ["fox", "brown"]);
      await set("judo_grade", "dan1");
      assert.deepEqual(await shown(), ["fox", "black"]);
      await set("judo_grade", null);
      assert.deepEqual(await shown(), ["fox", "white"]);
      await set("profile_picture_key", null);
      assert.deepEqual(await shown(), [null, null]);
    });

    it("BR-REC-009: a hidden page is told, and the record stays the same", async () => {
      const visible = await record("aino", "aino");
      await setVisible("aino", false);
      assert.deepEqual(await record("aino", "aino"), { ...visible, publicPage: "hidden" });
    });
  });

  describe("AC-REC-005 — Only those with a right see the private record", () => {
    it("AC-REC-005: a pending or rejected request gives nothing, an approved one the record", async () => {
      const unknown = await get("tiina", UNKNOWN);
      assert.equal(unknown.status, 404);
      const aino = person("aino");
      assert.deepEqual(await get("tiina", aino), unknown);
      assert.deepEqual(await get("mikko", aino), unknown);
      assert.deepEqual(await get("mikko", UNKNOWN), unknown);
      assert.deepEqual(await get("tiina", "not-an-id"), unknown);
      for (const target of [aino, UNKNOWN]) assert.equal((await get(null, target)).status, 401);

      const { rows } = await query("SELECT updated_at AS at FROM delegations WHERE id = $1", [
        TIINAS_REQUEST,
      ]);
      const version = `"${String((rows[0]?.["at"] as Date).getTime())}"`;
      const path = `/delegations/${TIINAS_REQUEST}`;
      assert.equal((await send("aino", "POST", `${path}/approve`, version)).status, 200);
      assert.deepEqual(await record("tiina", "aino"), await record("aino", "aino"));

      await restoreTables(db.pool(), ["delegations"]);
      assert.equal((await send("aino", "POST", `${path}/reject`, version)).status, 200);
      assert.deepEqual(await get("tiina", aino), unknown);
    });

    it("AC-REC-005: only an active guardian link counts", async () => {
      const seen: DelegationStatus[] = [];
      for (const each of DELEGATION_STATUSES) {
        await setDelegationStatus(db.pool(), person("aino"), each);
        if ((await status("tiina", "aino")) === 200) seen.push(each);
      }
      assert.deepEqual(seen, ["active"]);
    });

    it("AC-REC-005: a representative of her club sees it until Aino blocks the club", async () => {
      assert.equal(await status("ville", "aino"), 404);
      await query(
        `INSERT INTO club_memberships (id, person_id, club_id, representative, status)
         VALUES ($1, $2, $3, true, 'confirmed')`,
        [newId(), person("ville"), SEINAJOEN_JS],
      );
      assert.equal(await status("ville", "aino"), 200);

      // Her own membership has to be confirmed.
      const membership = "UPDATE club_memberships SET status = $2 WHERE person_id = $1";
      await query(membership, [person("aino"), "requested"]);
      assert.equal(await status("ville", "aino"), 404);
      await query(membership, [person("aino"), "confirmed"]);
      assert.equal(await status("ville", "aino"), 200);

      await query(
        `INSERT INTO person_club_blocks (id, person_id, club_id, blocked_by_account_id,
                                         created_at, updated_at)
         VALUES ($1, $2, $3, $4, now(), now())`,
        [newId(), person("aino"), SEINAJOEN_JS, account("aino")],
      );
      assert.deepEqual(await get("ville", person("aino")), await get("ville", UNKNOWN));
      assert.equal(await status("aino", "aino"), 200);
    });

    it("BR-REC-006: Administrators see it, and a competition's staff doesn't", async () => {
      assert.equal(await status("kaisa", "aino"), 200);
      assert.equal(await status("leena", "aino"), 404);
      assert.equal((await get("kaisa", UNKNOWN)).status, 404);
    });

    // Until coach links are built they give no rights (Q135, delivery-plan.md).
    it("Q135: a coach link gives no access yet", async () => {
      await insertDelegation(db.pool(), newId(), person("mikko"), person("aino"), {
        type: "coach",
      });
      assert.equal(await status("mikko", "aino"), 404);
    });

    it("an erased person has no record, not even for an Administrator", async () => {
      await query("UPDATE persons SET erased_at = now() WHERE id = $1", [person("lauri")]);
      assert.deepEqual(await get("kaisa", person("lauri")), await get("kaisa", UNKNOWN));
    });

    it("hard rule 2: no name reaches the log", async () => {
      await record("aino", "aino");
      await get("mikko", person("aino"));
      assert.ok(logs.length > 0);
      assert.doesNotMatch(logs.join("\n"), /Aino|Koskinen|Saarinen|Seinäjoen|2011-05-21/);
    });
  });

  describe("AC-REC-006 — A guardian's access ends on the 18th birthday", () => {
    it("AC-REC-006: at 00:00 Finnish time, before the nightly job; Kasper still sees it", async () => {
      clock.set(new Date("2027-03-08T23:59:00+02:00"));
      assert.equal(await status("marjut", "kasper"), 200);
      assert.equal(await status("kasper", "kasper"), 200);

      // Still 8.3. in UTC.
      clock.set(new Date("2027-03-09T00:00:00+02:00"));
      const { rows } = await query(
        "SELECT status FROM delegations WHERE delegate_person_id = $1 AND subject_person_id = $2",
        [person("marjut"), person("kasper")],
      );
      assert.deepEqual(rows, [{ status: "active" }]);
      assert.deepEqual(await get("marjut", person("kasper")), await get("marjut", UNKNOWN));
      assert.equal(await status("kasper", "kasper"), 200);
    });
  });

  describe("AC-REC-017 — Opponents link only to visible pages", () => {
    const opponents = async () => {
      const { matches } = await record("aino", "aino");
      return (name: string) => {
        const match = matches.find((m) => m.opponent.name === name);
        assert.ok(match, name);
        return match;
      };
    };

    it("AC-REC-017: only Ronja's name links; hidden, unlinked and erased look the same", async () => {
      await setVisible("milla", false);
      await query(
        `UPDATE matches SET contestant1_person_id = NULLIF(contestant1_person_id, $1::uuid),
                            contestant2_person_id = NULLIF(contestant2_person_id, $1::uuid)`,
        [person("pinja")],
      );
      let of = await opponents();
      assert.deepEqual(of("Ronja Saarinen").opponent, {
        name: "Ronja Saarinen",
        club: "JS Sakura, Kuopio",
        publicPageId: person("ronja"),
      });
      assert.deepEqual(of("Milla Hyvönen").opponent, {
        name: "Milla Hyvönen",
        club: "Oulun JK",
        publicPageId: null,
      });
      assert.deepEqual(of("Pinja Kallio").opponent, {
        name: "Pinja Kallio",
        club: "Lahden JS",
        publicPageId: null,
      });
      assert.deepEqual(Object.keys(of("Milla Hyvönen")), Object.keys(of("Pinja Kallio")));

      await query("UPDATE persons SET erased_at = now() WHERE id = $1", [person("ronja")]);
      of = await opponents();
      assert.deepEqual(of("Ronja Saarinen").opponent, {
        name: "Ronja Saarinen",
        club: "JS Sakura, Kuopio",
        publicPageId: null,
      });
      // Nowhere else in the answer either, whoever asks.
      for (const caller of ["aino", "kaisa"] as const) {
        const { text } = await get(caller, person("aino"));
        for (const name of ["milla", "pinja", "ronja"] as const) {
          assert.ok(!text.includes(person(name)), name);
        }
      }
    });
  });

  describe("AC-REC-018 — Kata and team results are left out", () => {
    it("AC-REC-018: with only those, Lauri's private record is empty", async () => {
      await query("DELETE FROM entry_participants WHERE person_id = $1", [person("lauri")]);
      await query(
        `INSERT INTO placements (id, competition_id, category_id, position, person_id,
                                 name_as_received, entry_type, created_at, updated_at)
         SELECT $1, competition_id, id, 1, $3, 'Lauri Peltonen', 'kata', now(), now()
           FROM categories WHERE id = $2`,
        [newId(), await addCategory(SAVON, "kata", "KATA"), person("lauri")],
      );
      await query(
        `INSERT INTO matches (id, competition_id, category_id, status, contestant1_person_id,
                              contestant1_name_as_received, contestant2_name_as_received,
                              win_reason, winner, created_at, updated_at)
         SELECT $1, competition_id, id, 'finished', $3, 'Lauri Peltonen', 'Tuomas Lahtinen', 'score', 1,
                now(), now()
           FROM categories WHERE id = $2`,
        [newId(), await addCategory(SAVON, "team", "TEAM"), person("lauri")],
      );
      const body = await record("lauri", "lauri");
      assert.deepEqual([body.history, body.matches], [[], []]);
      assert.deepEqual(body.totals, { wins: 0, losses: 0, winPercentage: null });
      assert.equal(body.achievements.competitions, 0);
      assert.equal(body.publicPage, "none");
    });
  });
});
