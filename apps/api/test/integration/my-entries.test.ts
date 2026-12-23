// getEntry and listMyEntries on the seeded database, through the real sign-in and authorization
// layer. "Today" is 22.11.2026 unless a test says otherwise.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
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
import type { EntryView } from "../../src/registration/entry-view.ts";
import { encodeCursor } from "../../src/paging.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(TODAY);

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const account = {
  sanna: id(4100),
  iida: id(4102),
  mikko: id(4103),
  aino: id(4104),
  jari: id(4105),
  leena: id(4106),
  kaisa: id(4108),
  heidi: id(4110),
  ville: id(4111),
  katja: id(4115),
};
const person = {
  eetu: id(4001),
  iida: id(4002),
  elias: id(4020),
  aatu: id(4022),
  sofia: id(4027),
  ville: id(4011),
};
const club = { tampere: id(1122), jukara: id(1134) };
const LAHTI = id(201);
const TALVIJUDO = id(202);
const POHJOINEN = id(204);
const SAVO = id(207);
const entries = { iidaLahti: id(4700), sofia: id(4710), ainoSavo: id(4711), iidaQueue: id(4722) };
const CONTACT = "koti@example.com";
const CONTACT_PHONE = "040 000 0001";

const RESTORED = [
  "competitions",
  "categories",
  "entries",
  "entry_participants",
  "entry_extra_values",
  "extra_field_definitions",
  "guardian_delegations",
  "person_club_blocks",
  "persons",
  "competition_staff",
];

interface EntryList {
  items: EntryView[];
  nextCursor: string | null;
}

let identity: LocalIdentity;
let transactions: TransactionRunner;
let logs: string[] = [];

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}

async function send(accountId: string, method: string, path: string, body?: unknown) {
  const app = createApp({
    routes,
    services: { ...testIntegrations(clock), clock, db: db.pool(), identity, transactions },
    logSink: (line) => logs.push(line),
  });
  const { accessToken } = await identity.signIn(accountId);
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(body === undefined
        ? {}
        : { "content-type": "application/json", "idempotency-key": randomUUID() }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const get = (accountId: string, path: string) => send(accountId, "GET", path);

async function read(accountId: string, entryId: string): Promise<EntryView> {
  const response = await get(accountId, `/entries/${entryId}`);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  const entry = JSON.parse(text) as EntryView;
  assert.equal(response.headers.get("etag"), entry.version);
  return entry;
}
async function list(accountId: string, search = ""): Promise<EntryList> {
  const response = await get(accountId, `/me/entries${search}`);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return JSON.parse(text) as EntryList;
}
async function ids(accountId: string, search = "") {
  return (await list(accountId, search)).items.map((entry) => entry.id);
}
/** All that the caller's own list shows, upcoming and past. */
const everything = async (accountId: string) => [
  ...(await list(accountId)).items,
  ...(await list(accountId, "?when=past")).items,
];
async function register(accountId: string, competitionId: string, entry: Record<string, unknown>) {
  const response = await send(accountId, "POST", `/competitions/${competitionId}/entries`, {
    entries: [{ contactEmail: CONTACT, contactPhone: CONTACT_PHONE, ...entry }],
  });
  assert.equal(response.status, 200);
  const { results } = (await response.json()) as { results: { id?: string }[] };
  assert.ok(results[0]?.id, JSON.stringify(results));
  return results[0].id;
}
const registerEetu = () =>
  register(account.sanna, TALVIJUDO, {
    personId: person.eetu,
    clubId: club.jukara,
    categoryId: id(40206),
    weightClass: "-30",
  });
const registerIida = () =>
  register(account.sanna, TALVIJUDO, {
    personId: person.iida,
    clubId: club.jukara,
    categoryId: id(40210),
    weightClass: "-44",
  });
/** Elias in P15, by Mikko as his Club Representative. */
const registerElias = () =>
  register(account.mikko, TALVIJUDO, {
    personId: person.elias,
    clubId: club.tampere,
    categoryId: id(40204),
    weightClass: "-50",
  });
describe("reading entries", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    await query("UPDATE accounts SET persona_shortcut = true WHERE id = $1", [account.katja]);
    for (const table of RESTORED)
      await query(`CREATE TABLE seeded_${table} AS SELECT * FROM ${table}`);
  });
  beforeEach(() => {
    clock.set(TODAY);
    logs = [];
  });
  afterEach(async () => {
    // Hard rule 2: identifiers and codes only.
    assert.ok(logs.length > 0);
    assert.doesNotMatch(
      logs.join("\n"),
      /@|040 000|Sanna|Lehtinen|Eetu|Iida|Elias|Salonen|Mikko|Rantanen|vegaani/,
    );
    for (const table of RESTORED) {
      await query(`DELETE FROM ${table}`);
      await query(`INSERT INTO ${table} SELECT * FROM seeded_${table}`);
    }
  });
  after(() => {
    clock.set(TODAY);
  });

  describe("AC-REG-018 — Who sees an entry", () => {
    it("AC-REG-018: Katja sees the entry Mikko made for Elias with its contact details, Jari gets 404", async () => {
      const entryId = await registerElias();
      const { items } = await list(account.katja);
      assert.deepEqual(
        items.map(({ id, registeredBy, contact, participants }) => ({
          id,
          registeredBy,
          contact,
          names: participants.map(({ firstName, lastName }) => `${firstName} ${lastName}`),
        })),
        [
          {
            id: entryId,
            registeredBy: { name: "Mikko Rantanen", via: "club_representative" },
            contact: { email: CONTACT, phone: CONTACT_PHONE },
            names: ["Elias Salonen"],
          },
        ],
      );
      const denied = await get(account.jari, `/entries/${entryId}`);
      const missing = await get(account.jari, `/entries/${id(4799)}`);
      for (const response of [denied, missing]) {
        assert.equal(response.status, 404);
        assert.equal(((await response.json()) as { code: string }).code, "not_found");
      }
      assert.deepEqual(await everything(account.jari).then((all) => all.map((e) => e.id)), [
        id(4702),
      ]);
    });

    it("BR-AUTH-009: a guardian link that is not active shows nothing", async () => {
      const entryId = await registerElias();
      for (const status of ["pending", "requested", "rejected", "revoked", "expired"]) {
        await query("UPDATE guardian_delegations SET status = $2 WHERE child_person_id = $1", [
          person.elias,
          status,
        ]);
        assert.deepEqual(await everything(account.katja), [], status);
        assert.equal((await get(account.katja, `/entries/${entryId}`)).status, 404, status);
      }
    });

    it("BR-AUTH-008: Ville loses Aatu's entry at midnight on his 18th birthday, Finnish time", async () => {
      await query("INSERT INTO guardian_delegations VALUES ($1, $2, $3, 'active')", [
        id(4690),
        person.ville,
        person.aatu,
      ]);
      const entryId = await register(account.ville, POHJOINEN, {
        personId: person.aatu,
        clubId: club.tampere,
        categoryId: id(40402),
        weightClass: "-73",
      });
      clock.set(new Date("2026-12-11T23:59:59+02:00"));
      assert.deepEqual(await ids(account.ville), [entryId]);
      assert.equal((await get(account.ville, `/entries/${entryId}`)).status, 200);
      clock.set(new Date("2026-12-12T00:00:00+02:00"));
      assert.deepEqual(await ids(account.ville), []);
      assert.equal((await get(account.ville, `/entries/${entryId}`)).status, 404);
    });

    it("authorization.md §8: a Club Representative sees the contact only of the entries they made", async () => {
      assert.ok((await read(account.mikko, entries.sofia)).contact);
      await query("UPDATE entries SET registered_by_account_id = $2 WHERE id = $1", [
        entries.sofia,
        account.kaisa,
      ]);
      const [listed] = (await list(account.mikko)).items.filter((e) => e.id === entries.sofia);
      assert.ok(listed && !("contact" in listed));
      assert.ok(!("contact" in (await read(account.mikko, entries.sofia))));
      // `registration.view_all` holders see it.
      assert.ok((await read(account.kaisa, entries.sofia)).contact);
    });

    it("BR-AUTH-006: a member who blocks the club disappears from its representative's list", async () => {
      assert.ok((await ids(account.mikko)).includes(entries.sofia));
      await query("INSERT INTO person_club_blocks VALUES ($1, $2, $3, $4, now(), now())", [
        id(5091),
        person.sofia,
        club.tampere,
        account.kaisa,
      ]);
      assert.ok(!(await ids(account.mikko)).includes(entries.sofia));
      assert.equal((await get(account.mikko, `/entries/${entries.sofia}`)).status, 404);
    });

    it("Q47: a Competition Responsible sees an entry with its contact, but may change nothing", async () => {
      await query(
        `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
         VALUES ($1, $2, $3, 'competition_responsible', false)`,
        [id(4590), account.heidi, POHJOINEN],
      );
      const entry = await read(account.heidi, entries.iidaQueue);
      assert.ok(entry.contact);
      const { canChangeCategory, canChangeContact, canWithdraw } = entry;
      assert.deepEqual([canChangeCategory, canChangeContact, canWithdraw], [false, false, false]);
    });
  });

  describe("AC-REG-019 — My registrations", () => {
    it("AC-REG-019: Sanna sees Eetu and Iida in Talvijudo until 5.12. and Iida 3rd on the waiting list", async () => {
      const eetu = await registerEetu();
      const iida = await registerIida();
      const { items, nextCursor } = await list(account.sanna);
      assert.equal(nextCursor, null);
      assert.deepEqual(
        items
          .filter(({ competitionId }) => competitionId !== LAHTI)
          .map((entry) => ({
            id: entry.id,
            competition: entry.competition.name,
            until: entry.competition.changesAllowedUntil,
            status: entry.status,
            queuePosition: entry.queuePosition,
            may: [entry.canChangeCategory, entry.canChangeContact, entry.canWithdraw],
          })),
        [
          ...[eetu, iida].sort().map((entryId) => ({
            id: entryId,
            competition: "Tampereen Talvijudo 2026",
            // 5.12.2026 at 23:59 in Finland.
            until: "2026-12-05T21:59:00.000Z",
            status: "registered",
            queuePosition: null,
            may: [true, true, true],
          })),
          {
            id: entries.iidaQueue,
            competition: "Pohjoisen Judokisat 2027",
            // It has no deadline of its own (Q129), and the answer doesn't invent one (#383).
            until: null,
            status: "waitlisted",
            queuePosition: 3,
            may: [true, true, true],
          },
        ],
      );
    });

    it("BR-REG-022: withdrawn entries stay in the list, and past ones are listed latest first", async () => {
      const eetu = await registerEetu();
      await query("UPDATE entries SET status = 'withdrawn' WHERE id = $1", [eetu]);
      const withdrawn = (await list(account.sanna)).items.find((entry) => entry.id === eetu);
      assert.equal(withdrawn?.status, "withdrawn");
      assert.equal(withdrawn.canWithdraw, false);

      // The day after Talvijudo.
      clock.set(new Date("2026-12-13T00:00:00+02:00"));
      assert.deepEqual(await ids(account.sanna), [entries.iidaQueue]);
      assert.deepEqual(await ids(account.sanna, "?when=past"), [eetu, entries.iidaLahti]);
      // Its last day is still upcoming.
      clock.set(new Date("2026-12-12T23:59:59+02:00"));
      assert.deepEqual(await ids(account.sanna), [eetu, entries.iidaQueue]);
    });

    it("BR-REG-022: staff roles add nothing to the caller's own list", async () => {
      // Kaisa is an Administrator without entries; Leena manages Savon Judo.
      assert.deepEqual(await everything(account.kaisa), []);
      assert.equal((await get(account.leena, `/entries/${entries.ainoSavo}`)).status, 200);
      const leena = await everything(account.leena);
      assert.deepEqual(
        leena.map((entry) => entry.id),
        [id(4703)],
      );
      assert.ok(leena.every(({ competitionId }) => competitionId !== SAVO));
    });

    it("domain-model.md §11: warnings and typed extra values are derived for each entry", async () => {
      const eetu = await registerEetu();
      const iida = await registerIida();
      for (const [number, key, type, required] of [
        [6001, "training_camp", "checkbox", true],
        [6002, "note", "text", false],
        [6003, "grade_years", "number", false],
      ] as const)
        await query(
          `INSERT INTO extra_field_definitions
             (id, competition_id, key, label_fi, label_en, type, required, position, created_at, updated_at)
           VALUES ($1, $2, $3, $3, $3, $4, $5, $6, now(), now())`,
          [id(number), TALVIJUDO, key, type, required, number],
        );
      for (const [number, field, value] of [
        [6101, 6001, "true"],
        [6102, 6002, "vegaani"],
        [6103, 6003, "2"],
      ] as const)
        await query(
          `INSERT INTO entry_extra_values
             (id, entry_id, extra_field_definition_id, value, created_at, updated_at)
           VALUES ($1, $2, $3, $4, now(), now())`,
          [id(number), iida, id(field), value],
        );
      await query("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [person.eetu]);
      const byId = new Map((await list(account.sanna)).items.map((entry) => [entry.id, entry]));
      assert.deepEqual(byId.get(eetu)?.warnings, [
        { code: "date_of_birth_missing" },
        { code: "extra_missing", params: { field: "training_camp" } },
      ]);
      assert.deepEqual(byId.get(eetu)?.extraValues, []);
      assert.deepEqual(byId.get(iida)?.warnings, []);
      assert.deepEqual(byId.get(iida)?.extraValues, [
        { key: "training_camp", value: true },
        { key: "note", value: "vegaani" },
        { key: "grade_years", value: 2 },
      ]);
      // Another competition's entry has none of these fields.
      assert.deepEqual(byId.get(entries.iidaQueue)?.warnings, []);
    });

    it("pages through both orders without skipping or repeating", async () => {
      await registerEetu();
      await registerIida();
      for (const when of ["upcoming", "past"]) {
        if (when === "past") clock.set(new Date("2027-12-31T12:00:00+02:00"));
        const all = await ids(account.sanna, `?when=${when}`);
        assert.ok(all.length >= 3);
        const paged: string[] = [];
        let cursor: string | null = null;
        do {
          const page: EntryList = await list(
            account.sanna,
            `?when=${when}&limit=1${cursor ? `&cursor=${cursor}` : ""}`,
          );
          assert.equal(page.items.length, 1);
          paged.push(...page.items.map((entry) => entry.id));
          cursor = page.nextCursor;
        } while (cursor);
        assert.deepEqual(paged, all);
      }
    });

    it("refuses a malformed query, and a cursor of the other list or over a day old", async () => {
      const { nextCursor } = await list(account.sanna, "?limit=1");
      assert.ok(nextCursor);
      const status = async (search: string) =>
        (await get(account.sanna, `/me/entries${search}`)).status;
      for (const search of [
        "?when=now",
        "?limit=0",
        "?limit=201",
        "?limit=1&limit=2",
        "?cursor=abc",
        `?when=past&cursor=${nextCursor}`,
      ])
        assert.equal(await status(search), 400, search);
      for (const day of ["2026-02-30", "2026-11-31", "0000-01-01"]) {
        const cursor = encodeCursor(["upcoming"], [day, entries.iidaQueue], TODAY);
        assert.equal(await status(`?cursor=${cursor}`), 400, day);
      }
      assert.equal(await status(`?limit=1&cursor=${nextCursor}`), 200);
      clock.set(new Date(TODAY.getTime() + 24 * 60 * 60 * 1000 + 1));
      assert.equal(await status(`?limit=1&cursor=${nextCursor}`), 400);
    });
  });

  describe("AC-AUTH-014 — Lists match single-item access", () => {
    it("AC-AUTH-014: Sanna opens every entry she lists, and no other family's or club's appears", async () => {
      await registerEetu();
      await registerElias();
      const all = await everything(account.sanna);
      assert.ok(all.length >= 3);
      for (const entry of all) {
        assert.deepEqual(await read(account.sanna, entry.id), entry);
        for (const { personId } of entry.participants)
          assert.ok([person.eetu, person.iida].includes(personId));
      }
    });

    it("AC-AUTH-014: for everyone without a staff role, the list holds exactly the entries they can open", async () => {
      await registerEetu();
      await registerElias();
      const existing = (await query<{ id: string }>("SELECT id FROM entries ORDER BY id")).map(
        (row) => row.id,
      );
      for (const caller of [
        account.sanna,
        account.iida,
        account.mikko,
        account.aino,
        account.jari,
        account.katja,
        account.ville,
      ]) {
        const listed = new Map((await everything(caller)).map((entry) => [entry.id, entry]));
        for (const entryId of existing) {
          const response = await get(caller, `/entries/${entryId}`);
          const entry = listed.get(entryId);
          assert.equal(response.status, entry ? 200 : 404, `${caller} ${entryId}`);
          if (entry) assert.deepEqual(await response.json(), entry);
        }
      }
    });

    it("BR-AUTH-013: an entry with a participant the caller doesn't cover is not theirs", async () => {
      const eetu = await registerEetu();
      await query(
        `INSERT INTO entry_participants
             (id, entry_id, person_id, position, club_id_snapshot, created_at, updated_at)
           SELECT $1, entry_id, $2, 2, club_id_snapshot, created_at, updated_at
             FROM entry_participants WHERE entry_id = $3`,
        [id(4899), person.elias, eetu],
      );
      assert.ok(!(await ids(account.sanna)).includes(eetu));
      assert.equal((await get(account.sanna, `/entries/${eetu}`)).status, 404);
      // One member is enough for the club's representative.
      assert.ok((await ids(account.mikko)).includes(eetu));
      assert.equal((await get(account.mikko, `/entries/${eetu}`)).status, 200);
    });
  });
});
