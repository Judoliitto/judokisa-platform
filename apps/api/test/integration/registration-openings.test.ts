// What is recorded when an Administrator reads registrations (features/admin.md BR-ADM-018), on the
// seeded database, through the real sign-in and authorization layer. "Today" is 22.11.2026.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { afterEach, before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const start = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(start);

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const people = {
  sanna: 4000,
  eetu: 4001,
  iida: 4002,
  mikko: 4003,
  leena: 4006,
  kaisa: 4008,
  heidi: 4010,
  ville: 4011,
  elias: 4020,
  lauri: 4024,
  antti: 4009,
  mantas: 4043,
} as const;
type Name = keyof typeof people;
const person = (name: Name) => id(people[name]);
const account = (name: Name) => id(people[name] + 100);
const club = { oulu: id(1089), tampere: id(1122), jukara: id(1134) };
const LAHTI = id(201);
const TALVIJUDO = id(202);
const category = { M: id(40201), P11: id(40206) };
/** Iida's entry in Lahti, by Sanna; Sofia's in Tampere, by Mikko; and Mantas on a waiting list. */
const entries = { iida: id(4700), sofia: id(4710), mantas: id(4733) };
const EVERY_NAME = /Iida|Lehtinen|Mantas|Petrauskas|Eetu|@/;

const changed = [
  "categories",
  "club_memberships",
  "competitions",
  "entries",
  "entry_extra_values",
  "entry_participants",
  "federation_roles",
];
let transactions: TransactionRunner;
let identity: LocalIdentity;
let logs: string[] = [];

const query = async (sql: string, values: unknown[] = []) =>
  (await db.pool().query<Record<string, unknown>>(sql, values)).rows;
/** The recorded openings, in order: who, and what kind of record and which. */
const openings = async () =>
  (
    await query(
      `SELECT actor_account_id AS actor, via, action, entity_type AS type, entity_id AS id,
              before, after
         FROM audit_entries WHERE action IN ('person_viewed', 'person_list_viewed')
        ORDER BY occurred_at, id`,
    )
  ).map(({ actor, via, action, type, id: about, before: from, after: to }) => {
    assert.deepEqual([via, from, to], ["administrator", null, null]);
    assert.equal(action, type === "person" ? "person_viewed" : "person_list_viewed");
    return [actor, type, about];
  });
const actions = async () =>
  (await query("SELECT action FROM audit_entries ORDER BY action")).map(({ action }) => action);
const forget = () => query("DELETE FROM audit_entries");

const later = (minutes: number) => {
  clock.set(new Date(start.getTime() + minutes * 60_000));
};

let roleNumber = 4800;
const makeAdministrator = (name: Name) =>
  query("INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')", [
    id(roleNumber++),
    account(name),
  ]);
const makeRepresentative = (name: Name, clubId: string) =>
  query(
    `INSERT INTO club_memberships (id, person_id, club_id, representative, status)
     VALUES ($1, $2, $3, true, 'confirmed')
     ON CONFLICT (person_id, club_id) DO UPDATE SET representative = true`,
    [id(roleNumber++), person(name), clubId],
  );

/** Every transaction that writes an opening fails. */
const withoutOpenings = (): TransactionRunner => ({
  write: (name, fn) =>
    transactions.write(name, (tx) =>
      fn({
        query: (text, values) =>
          text.includes("INTO audit_entries") &&
          values?.some((value) => value === "person_viewed" || value === "person_list_viewed")
            ? Promise.reject(new Error("The audit log can't be written"))
            : tx.query(text, values),
      }),
    ),
});

interface Call {
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
  /** The entry whose current version is sent. */
  readonly version?: string;
}
async function send(
  caller: Name,
  { method, path, body, version }: Call,
  runner: TransactionRunner = transactions,
) {
  const [row] = version
    ? await query("SELECT updated_at AS at FROM entries WHERE id = $1", [version])
    : [];
  const app = createApp({
    routes,
    services: { ...testIntegrations(clock), db: db.pool(), clock, identity, transactions: runner },
    logSink: (line) => logs.push(line),
  });
  const { accessToken } = await identity.signInAccount(account(caller));
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(row ? { "if-match": `"${String((row["at"] as Date).getTime())}"` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(method === "POST" ? { "idempotency-key": randomUUID() } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function answer<Body>(caller: Name, call: Call): Promise<Body> {
  const response = await send(caller, call);
  const text = await response.text();
  assert.equal(response.status, 200, `${call.path}: ${text}`);
  return JSON.parse(text) as Body;
}

const get = (path: string): Call => ({ method: "GET", path });
const entry = (entryId: string) => get(`/entries/${entryId}`);
const change = (entryId: string, body: unknown, search = ""): Call => ({
  method: "PATCH",
  path: `/entries/${entryId}${search}`,
  body,
  version: entryId,
});
const register = (names: readonly Name[], search = ""): Call => ({
  method: "POST",
  path: `/competitions/${TALVIJUDO}/entries${search}`,
  body: {
    entries: names.map((name) => ({
      personId: person(name),
      clubId: name === "eetu" ? club.jukara : club.tampere,
      ...(name === "eetu"
        ? { categoryId: category.P11, weightClass: "-30" }
        : { categoryId: category.M, weightClass: "-73" }),
      contactEmail: "koti@example.com",
    })),
  },
});
const list = (competitionId: string, search = "") =>
  get(`/competitions/${competitionId}/entries${search}`);
const members = (clubId: string, search = "") =>
  get(`/competitions/${TALVIJUDO}/registration-options?clubId=${clubId}${search}`);
const mine = get("/me/entries");

interface Page {
  readonly items: readonly unknown[];
  readonly nextCursor: string | null;
}
/** Reads every page and returns how many there were. */
async function readAll(caller: Name, first: (search: string) => Call): Promise<number> {
  let pages = 0;
  let cursor: string | null = null;
  do {
    const search: string = cursor === null ? "" : `&cursor=${cursor}`;
    const page: Page = await answer<Page>(caller, first(search));
    assert.ok(page.items.length > 0);
    cursor = page.nextCursor;
    pages += 1;
  } while (cursor !== null);
  return pages;
}

describe("BR-ADM-018: an Administrator's reading of registrations", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool(), {
      forcedConflicts: ["person.view", "entry.update", "entry.withdraw", "entry.create"],
    });
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    await snapshotTables(db.pool(), changed);
  });
  beforeEach(() => {
    clock.set(start);
    logs = [];
  });
  afterEach(async () => {
    // Hard rule 2: identifiers and codes only.
    assert.doesNotMatch(logs.join("\n"), EVERY_NAME);
    await restoreTables(db.pool(), changed);
    await forget();
  });

  describe("AC-ADM-018: lists", () => {
    it("AC-ADM-018: a competition's pages, read twice within an hour, make one entry", async () => {
      const read = () => readAll("kaisa", (search) => list(LAHTI, `?limit=100${search}`));
      assert.ok((await read()) > 1);
      later(59);
      await read();
      assert.deepEqual(await openings(), [[account("kaisa"), "competition", LAHTI]]);
      later(60);
      await read();
      assert.equal((await openings()).length, 2);
      // Another competition is another list.
      later(61);
      await answer("kaisa", list(TALVIJUDO));
      assert.deepEqual((await openings()).at(-1), [account("kaisa"), "competition", TALVIJUDO]);
    });

    it("a list without anyone in it isn't recorded", async () => {
      const { items } = await answer<Page>("kaisa", list(LAHTI, "?status=removed"));
      assert.deepEqual(items, []);
      assert.deepEqual(await openings(), []);
    });

    it("a list with only the Administrator's own child is still the organizers' list", async () => {
      await makeAdministrator("sanna");
      await query("UPDATE entries SET status = 'withdrawn' WHERE id = $1", [entries.iida]);
      const { items } = await answer<Page>("sanna", list(LAHTI, "?status=withdrawn"));
      assert.equal(items.length, 1);
      assert.deepEqual(await openings(), [[account("sanna"), "competition", LAHTI]]);
    });

    it("AC-ADM-018: a club's members make one entry about the club", async () => {
      assert.ok(
        (await readAll("kaisa", (search) => members(club.tampere, `&limit=5${search}`))) > 1,
      );
      later(1);
      await answer("kaisa", members(club.jukara));
      await answer("kaisa", members(club.jukara));
      assert.deepEqual(await openings(), [
        [account("kaisa"), "club", club.tampere],
        [account("kaisa"), "club", club.jukara],
      ]);
    });

    it("AC-ADM-018: My registrations of a Club Representative who is also an Administrator", async () => {
      await makeRepresentative("ville", club.jukara);
      const contacts = async () => {
        const { items } = await answer<{ items: { contact?: unknown }[] }>("ville", mine);
        assert.ok(items.length > 0);
        return items.filter(({ contact }) => contact !== undefined).length;
      };
      // Sanna made the registrations, so a representative doesn't see their contact details.
      assert.equal(await contacts(), 0);
      assert.deepEqual(await openings(), []);
      await makeAdministrator("ville");
      assert.ok((await contacts()) > 0);
      await contacts();
      assert.deepEqual(await openings(), [[account("ville"), "club", club.jukara]]);
    });

    it("My registrations name each club concerned, and no other", async () => {
      await makeRepresentative("ville", club.jukara);
      await makeRepresentative("ville", club.oulu);
      await makeAdministrator("ville");
      await answer("ville", mine);
      assert.deepEqual(
        new Set((await openings()).map(([, , about]) => about)),
        new Set([club.jukara, club.oulu]),
      );
      assert.equal((await openings()).length, 2);
    });
  });

  describe("AC-ADM-018: one registration", () => {
    it("AC-ADM-018: opening Iida's registration and changing it: one opening, and the change", async () => {
      await answer("kaisa", entry(entries.iida));
      await answer("kaisa", change(entries.iida, { weightClass: "-48" }));
      assert.deepEqual(await openings(), [[account("kaisa"), "person", person("iida")]]);
      assert.deepEqual(await actions(), ["entry_changed", "person_viewed"]);
      // The person's page within the hour is the same opening.
      await answer("kaisa", get(`/users/${person("iida")}`));
      assert.equal((await openings()).length, 1);
    });

    const operations: readonly (readonly [string, Call, readonly Name[]])[] = [
      ["getEntry", entry(entries.iida), ["iida"]],
      ["updateEntry", change(entries.iida, { weightClass: "-48" }), ["iida"]],
      ["updateEntry without a change", change(entries.iida, { acceptWarnings: true }), ["iida"]],
      [
        "updateEntry as a dry run",
        change(entries.iida, { weightClass: "-48" }, "?dryRun=true"),
        ["iida"],
      ],
      [
        "withdrawEntry",
        { method: "POST", path: `/entries/${entries.iida}/withdraw`, version: entries.iida },
        ["iida"],
      ],
      [
        "promoteEntry",
        { method: "POST", path: `/entries/${entries.mantas}/promote`, version: entries.mantas },
        ["mantas"],
      ],
      ["createEntries", register(["eetu", "lauri"]), ["eetu", "lauri"]],
      [
        "createEntries as a dry run",
        register(["eetu", "lauri"], "?dryRun=true"),
        ["eetu", "lauri"],
      ],
    ];
    for (const [name, call, whom] of operations) {
      it(`${name} records each participant once`, async () => {
        await answer("kaisa", call);
        assert.deepEqual(
          (await openings()).sort(),
          whom.map((each) => [account("kaisa"), "person", person(each)]).sort(),
        );
      });

      it(`${name} without the entry is an error without the details, and saves nothing`, async () => {
        const saved = () => query("SELECT id, status, weight_class FROM entries ORDER BY id");
        const before = await saved();
        const response = await send("kaisa", call, withoutOpenings());
        assert.equal(response.status, 500);
        assert.doesNotMatch(await response.text(), EVERY_NAME);
        assert.deepEqual(await actions(), []);
        assert.deepEqual(await saved(), before);
      });
    }

    it("lists without the entry are errors without the details", async () => {
      await makeRepresentative("ville", club.jukara);
      await makeAdministrator("ville");
      for (const call of [list(LAHTI), members(club.jukara), mine]) {
        const response = await send("ville", call, withoutOpenings());
        assert.equal(response.status, 500, call.path);
        assert.doesNotMatch(await response.text(), EVERY_NAME);
      }
      assert.deepEqual(await openings(), []);
    });

    it("a person whose registration is refused isn't recorded", async () => {
      await answer("kaisa", register(["lauri"]));
      await forget();
      const { results } = await answer<{ results: { outcome: string }[] }>(
        "kaisa",
        register(["lauri"]),
      );
      assert.equal(results[0]?.outcome, "failed");
      assert.deepEqual(await openings(), []);
    });

    it("every participant is recorded, but not the Administrator's own child", async () => {
      await query(
        `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
         VALUES ($1, $2, $3, 2, $4, $4)`,
        [id(4990), entries.iida, person("elias"), start],
      );
      await answer("kaisa", entry(entries.iida));
      assert.deepEqual((await openings()).map(([, , about]) => about).sort(), [
        person("iida"),
        person("elias"),
      ]);
      await forget();
      // Sanna isn't Elias's guardian, so only the role lets her open the pair.
      await makeAdministrator("sanna");
      await answer("sanna", entry(entries.iida));
      assert.deepEqual(await openings(), [[account("sanna"), "person", person("elias")]]);
    });

    it("a Club Representative who is also an Administrator, for a member somebody else registered", async () => {
      await makeRepresentative("ville", club.jukara);
      await answer("ville", entry(entries.iida));
      assert.deepEqual(await openings(), []);
      await makeAdministrator("ville");
      await answer("ville", entry(entries.iida));
      assert.deepEqual(await openings(), [[account("ville"), "person", person("iida")]]);
    });
  });

  describe("AC-ADM-018: another relationship already gives the details", () => {
    it("AC-ADM-018: the competition's Competition Manager or Responsible, also an Administrator", async () => {
      for (const name of ["leena", "heidi"] as const) {
        await makeAdministrator(name);
        await answer(name, list(LAHTI));
        await answer(name, entry(entries.iida));
      }
      await answer("leena", change(entries.iida, { weightClass: "-48" }));
      assert.deepEqual(await openings(), []);
      // Not a competition of hers.
      await answer("leena", list(TALVIJUDO));
      assert.deepEqual(await openings(), [[account("leena"), "competition", TALVIJUDO]]);
    });

    it("AC-ADM-018: a guardian who is also an Administrator, and one's own registrations", async () => {
      await makeAdministrator("sanna");
      await answer("sanna", entry(entries.iida));
      await answer("sanna", mine);
      await answer("sanna", change(entries.iida, { contactPhone: "040 000 0001" }));
      await answer("sanna", register(["eetu"]));
      assert.deepEqual(await openings(), []);
    });

    it("a Club Representative who is also an Administrator, for what they registered", async () => {
      await makeAdministrator("mikko");
      await answer("mikko", entry(entries.sofia));
      await answer("mikko", mine);
      await answer("mikko", register(["lauri"]));
      assert.deepEqual(await openings(), []);
      // The members include minors, whose contact details only the role gives.
      await answer("mikko", members(club.tampere));
      assert.deepEqual(await openings(), [[account("mikko"), "club", club.tampere]]);
    });

    it("a representative of a club with adults only gets nothing more as an Administrator", async () => {
      await makeRepresentative("antti", club.oulu);
      await makeAdministrator("antti");
      const { items } = await answer<Page>("antti", members(club.oulu));
      assert.ok(items.length > 1);
      assert.deepEqual(await openings(), []);
    });

    it("AC-ADM-018: nobody without the Administrator role, nor public lists", async () => {
      await answer("leena", list(LAHTI));
      await answer("heidi", entry(entries.iida));
      await answer("mikko", members(club.tampere));
      await answer("mikko", mine);
      await answer("sanna", entry(entries.iida));
      await answer("kaisa", get("/competitions"));
      await answer("kaisa", get(`/competitions/${LAHTI}/competitors`));
      assert.deepEqual(await openings(), []);
    });
  });
});
