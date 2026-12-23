// getRegistrationOptions on the seeded database, through the real sign-in and authorization
// layer: AC-REG-008, and the options part of AC-REG-001, AC-REG-010 and AC-AUTH-005 (#338
// completes them with the refused registrations). "Today" is 22.11.2026. The extra guardian
// links and blocks exist only in the test database (specs/sample-data.md §2.4).
import assert from "node:assert/strict";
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
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(TODAY);

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const account = {
  sanna: id(4100),
  mikko: id(4103),
  aino: id(4104),
  jari: id(4105),
  leena: id(4106),
  kaisa: id(4108),
  ville: id(4111),
  katja: id(4115),
};
const person = {
  sanna: id(4000),
  eetu: id(4001),
  iida: id(4002),
  mikko: id(4003),
  aino: id(4004),
  ville: id(4011),
  katja: id(4015),
  onni: id(4017),
  veeti: id(4018),
  elias: id(4020),
  aatu: id(4022),
  lauri: id(4024),
  sofia: id(4027),
  topias: id(4029),
  saga: id(4030),
};
const club = { tampere: id(1122), jukara: id(1134) };
const TALVIJUDO = id(202);
const LAHTI = id(201);
const POHJOINEN = id(204);
const ESPOO_DRAFT = id(205);
const NONE = { email: null, phone: null };
const MIKKO = { email: "mikko.rantanen@example.com", phone: null };
const LEENA = { email: "leena.virtanen@example.com", phone: null };

interface Contact {
  email: string | null;
  phone: string | null;
}
interface PersonOptions {
  personId: string;
  firstName: string;
  relationship: string;
  birthYear: number | null;
  personVersion: string | null;
  clubs: { id: string; name: string }[];
  defaultClubId: string | null;
  categories: {
    categoryId: string;
    eligible: boolean | null;
    wouldWaitlist: boolean;
    warnings: { code: string }[];
  }[];
  proposedCategoryId: string | null;
  proposedWeightClass: string | null;
  contact: Contact;
  existingEntries: { entryId: string; status: string; weightClass: string | null }[];
}
interface Options {
  registrationState: string;
  representedClubs: { id: string; name: string }[];
  categories: { id: string; code: string; entryType: string }[];
  extraFields: unknown[];
  items: PersonOptions[];
  nextCursor: string | null;
}

let identity: LocalIdentity;
let transactions: TransactionRunner;
let logs: string[] = [];

async function request(accountId: string, query = "", competitionId = TALVIJUDO) {
  const app = createApp({
    routes,
    services: { ...testIntegrations(clock), clock, db: db.pool(), identity, transactions },
    logSink: (line) => logs.push(line),
  });
  const { accessToken } = await identity.signIn(accountId);
  return app.request(`/api/v1/competitions/${competitionId}/registration-options${query}`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
}
async function options(accountId: string, query = "", competitionId = TALVIJUDO) {
  const response = await request(accountId, query, competitionId);
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return (await response.json()) as Options;
}
async function onePerson(accountId: string, personId: string, competitionId = TALVIJUDO) {
  const { items } = await options(accountId, `?personId=${personId}`, competitionId);
  assert.equal(items.length, 1);
  const [item] = items;
  assert.ok(item);
  assert.equal(item.personId, personId);
  return item;
}
/** The caller gets the same answer as for a person that does not exist. */
async function assertHidden(accountId: string, personId: string, competitionId = TALVIJUDO) {
  const [hidden, missing] = await Promise.all(
    [personId, id(4999)].map(async (each) => {
      const response = await request(accountId, `?personId=${each}`, competitionId);
      const body = (await response.json()) as Record<string, unknown>;
      delete body["traceId"];
      return { status: response.status, body };
    }),
  );
  assert.equal(hidden?.status, 404);
  assert.deepEqual(hidden, missing);
}
const names = ({ items }: Options) => items.map(({ firstName }) => firstName);
const codes = ({ categories }: Options, ids: (string | null)[]) =>
  ids.map((each) => categories.find((category) => category.id === each)?.code);

async function link(linkId: number, guardianId: string, childId: string, status: string) {
  await db
    .pool()
    .query("INSERT INTO guardian_delegations VALUES ($1, $2, $3, $4)", [
      id(linkId),
      guardianId,
      childId,
      status,
    ]);
}

describe("registration options", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    // Katja has no shortcut in the persona list.
    await db
      .pool()
      .query("UPDATE accounts SET persona_shortcut = true WHERE id = $1", [account.katja]);
  });
  beforeEach(() => {
    clock.set(TODAY);
    logs = [];
  });
  afterEach(async () => {
    await db.pool().query("DELETE FROM guardian_delegations WHERE id >= $1", [id(4690)]);
    const log = logs.join("\n");
    assert.ok(log.length > 0);
    assert.doesNotMatch(
      log,
      /@|040 000|Sanna|Lehtinen|Eetu|Iida|Aino|Koskinen|Mikko|Rantanen|Aatu|Onni|Topias|Saga|\d{4}-\d{2}-\d{2}"/,
      "logs hold only IDs and codes",
    );
  });

  describe("AC-REG-001 — Who can be registered", () => {
    it("AC-REG-001: Sanna can choose herself, Eetu and Iida", async () => {
      const found = await options(account.sanna);
      assert.deepEqual(
        found.items.map(({ firstName, relationship }) => [firstName, relationship]),
        [
          ["Sanna", "self"],
          ["Eetu", "guardian"],
          ["Iida", "guardian"],
        ],
      );
      assert.equal(found.registrationState, "open");
      assert.deepEqual(found.representedClubs, []);
      assert.equal(found.nextCursor, null);
    });

    it("AC-REG-001: Aino Koskinen is not among Sanna's options, also when asked for by ID", async () => {
      await assertHidden(account.sanna, person.aino);
    });

    it("AC-REG-001: Mikko can choose his club's confirmed members, not Topias Räsänen or Saga Berg", async () => {
      const found = await options(account.mikko, `?clubId=${club.tampere}`);
      assert.deepEqual(names(found), [
        "Mikko",
        "Niilo",
        "Onni",
        "Leevi",
        "Ella",
        "Veeti",
        "Sofia",
        "Aatu",
        "Emma",
        "Kasper",
        "Lauri",
        "Elias",
        "Venla",
      ]);
      assert.deepEqual(
        found.items.slice(0, 2).map(({ relationship }) => relationship),
        ["self", "club_representative"],
      );
      assert.deepEqual(
        found.representedClubs.map((each) => each.id),
        [club.tampere],
      );
      // Without the club, only himself.
      assert.deepEqual(names(await options(account.mikko)), ["Mikko"]);
    });

    it("AC-REG-001: a club the caller does not represent answers like one that does not exist", async () => {
      for (const [caller, clubId] of [
        [account.sanna, club.jukara],
        [account.mikko, club.jukara],
        [account.mikko, id(1999)],
        // A Competition Manager registers one person at a time.
        [account.leena, club.tampere],
      ] as const) {
        assert.equal((await request(caller, `?clubId=${clubId}`, LAHTI)).status, 404);
      }
    });

    it("Q122: an Administrator may list any club, still without those who blocked it", async () => {
      const found = await options(account.kaisa, `?clubId=${club.tampere}`);
      assert.deepEqual(
        names(found).sort(),
        names(await options(account.mikko, `?clubId=${club.tampere}`)).sort(),
      );
      assert.ok(found.items.every(({ relationship }) => relationship === "staff"));
      assert.deepEqual(found.representedClubs, []);
    });

    it("AC-REG-001: a Competition Manager finds anyone in their own competition only", async () => {
      const iida = await onePerson(account.leena, person.iida, LAHTI);
      assert.equal(iida.relationship, "staff");
      assert.deepEqual(iida.contact, LEENA);
      assert.deepEqual(
        iida.clubs.map((each) => each.id),
        [club.jukara],
      );
      await assertHidden(account.leena, person.iida, TALVIJUDO);
    });
  });

  describe("AC-AUTH-005 — Pending membership and blocked club are outside club scope", () => {
    it("AC-AUTH-005: neither Topias nor Saga is in Mikko's list or found by ID", async () => {
      const found = names(await options(account.mikko, `?clubId=${club.tampere}&limit=200`));
      assert.ok(!found.includes("Topias") && !found.includes("Saga"));
      await assertHidden(account.mikko, person.topias);
      await assertHidden(account.mikko, person.saga);
    });

    it("AC-AUTH-005: a new block applies to the next request", async () => {
      assert.equal(
        (await onePerson(account.mikko, person.elias)).relationship,
        "club_representative",
      );
      await db
        .pool()
        .query("INSERT INTO person_club_blocks VALUES ($1, $2, $3, $4, now(), now())", [
          id(5090),
          person.elias,
          club.tampere,
          account.katja,
        ]);
      try {
        await assertHidden(account.mikko, person.elias);
        const listed = names(await options(account.mikko, `?clubId=${club.tampere}`));
        assert.ok(!listed.includes("Elias"));
        // The block concerns the club, not his guardian.
        assert.equal((await onePerson(account.katja, person.elias)).relationship, "guardian");
      } finally {
        await db.pool().query("DELETE FROM person_club_blocks WHERE id = $1", [id(5090)]);
      }
    });
  });

  describe("AC-REG-008 — Proposal order", () => {
    it("AC-REG-008: P11 is proposed for Veeti and P13 is eligible too, both before the others", async () => {
      const found = await options(account.mikko, `?personId=${person.veeti}`);
      const [veeti] = found.items;
      assert.ok(veeti);
      assert.deepEqual(codes(found, [veeti.proposedCategoryId]), ["P11"]);
      const eligible = veeti.categories.filter((category) => category.eligible);
      assert.deepEqual(
        codes(
          found,
          eligible.map(({ categoryId }) => categoryId),
        ),
        // The competition's category order, not the proposal first (BR-REG-008, Q123).
        ["P13", "P11"],
      );
      assert.deepEqual(veeti.categories.slice(0, 2), eligible, "eligible ones first");
      assert.equal(veeti.categories.length, found.categories.length);
      assert.equal(veeti.proposedWeightClass, "-38");
    });

    it("AC-REG-008: T18 is proposed for Sofia, who saved it as her default", async () => {
      await db
        .pool()
        .query("UPDATE persons SET default_category_code = 'T18' WHERE id = $1", [person.sofia]);
      const found = await options(account.mikko, `?personId=${person.sofia}`);
      assert.deepEqual(codes(found, [found.items[0]?.proposedCategoryId ?? null]), ["T18"]);
    });
  });

  describe("AC-REG-010 — Contact order for minors", () => {
    it("AC-REG-010: Aino's own email is pre-filled, also with a pending guardian request", async () => {
      const [aino, ...others] = (await options(account.aino)).items;
      assert.equal(others.length, 0);
      assert.deepEqual(aino?.contact, { email: "aino.koskinen@example.com", phone: null });
    });

    it("AC-REG-010: Mikko's own details are pre-filled for Onni, who has no account, email or guardian", async () => {
      assert.deepEqual((await onePerson(account.mikko, person.onni)).contact, MIKKO);
      // An Administrator may see the details, and there are none.
      assert.deepEqual((await onePerson(account.kaisa, person.onni)).contact, NONE);
    });

    it("AC-REG-010: a registrant gets the same answer whether the hidden details exist or not", async () => {
      const setPhone = (personId: string, phone: string | null) =>
        db.pool().query("UPDATE persons SET phone = $2 WHERE id = $1", [personId, phone]);
      const setEmail = (personId: string, email: string | null) =>
        db.pool().query("UPDATE persons SET email = $2 WHERE id = $1", [personId, email]);
      await setPhone(person.mikko, "040 000 0003");
      try {
        for (const [caller, contact] of [
          [account.mikko, { ...MIKKO, phone: "040 000 0003" }],
          [account.leena, LEENA],
        ] as const) {
          const answer = async () => {
            const response = await request(caller, `?personId=${person.onni}`, LAHTI);
            assert.equal(response.status, 200);
            return response.text();
          };
          const missing = await answer();
          assert.deepEqual((JSON.parse(missing) as Options).items[0]?.contact, contact);

          await setPhone(person.onni, "040 000 0004");
          assert.equal(await answer(), missing, "a phone only");
          await setEmail(person.onni, "onni.heikkinen@example.com");
          assert.equal(await answer(), missing, "an email and a phone");
          await link(4690, person.ville, person.onni, "active");
          assert.equal(await answer(), missing, "also a guardian");
          await setPhone(person.onni, null);
          await setEmail(person.onni, null);
          assert.equal(await answer(), missing, "a guardian only");
          await db.pool().query("DELETE FROM guardian_delegations WHERE id = $1", [id(4690)]);
        }
      } finally {
        await setPhone(person.mikko, null);
        await setPhone(person.onni, null);
        await setEmail(person.onni, null);
      }
    });

    it("BR-REG-011: a guardian's details for Eetu, Iida's own for Iida, the registrant's for an adult", async () => {
      const sanna = { email: "sanna.lehtinen@example.com", phone: "040 000 0001" };
      assert.deepEqual(
        (await options(account.sanna)).items.map(({ contact }) => contact),
        [sanna, sanna, { email: "iida.lehtinen@example.com", phone: null }],
      );
      assert.deepEqual((await onePerson(account.mikko, person.lauri)).contact, MIKKO);
    });

    it("BR-AUTH-014: a Club Representative learns no contact details of a member or a guardian", async () => {
      await db
        .pool()
        .query("UPDATE persons SET email = 'elias.salonen@example.com' WHERE id = $1", [
          person.elias,
        ]);
      const response = await request(account.mikko, `?clubId=${club.tampere}`);
      const body = await response.text();
      const emails = new Set(body.match(/[\w.]+@[\w.]+/g));
      assert.deepEqual([...emails], ["mikko.rantanen@example.com"]);
      assert.deepEqual((await onePerson(account.mikko, person.elias)).contact, MIKKO);
      assert.equal(
        (await onePerson(account.katja, person.elias)).contact.email,
        "elias.salonen@example.com",
      );
    });

    it("Q119: each guardian gets their own details; an Administrator the earliest guardian's", async () => {
      await link(4690, person.katja, person.eetu, "active");
      const email = async (caller: string) => (await onePerson(caller, person.eetu)).contact.email;
      assert.equal(await email(account.sanna), "sanna.lehtinen@example.com");
      assert.equal(await email(account.katja), "katja.salonen@example.com");
      assert.equal(await email(account.kaisa), "sanna.lehtinen@example.com");
    });
  });

  describe("hard rule 4 — guardians", () => {
    it("BR-AUTH-008: Ville loses Aatu at 00:00 Finnish time on the 18th birthday, although the link is still active", async () => {
      await link(4690, person.ville, person.aatu, "active");
      clock.set(new Date("2026-12-11T23:59:59.999+02:00"));
      assert.deepEqual(names(await options(account.ville)), ["Ville", "Aatu"]);
      const before = await onePerson(account.ville, person.aatu);
      assert.equal(before.relationship, "guardian");
      assert.equal(
        (await onePerson(account.kaisa, person.aatu)).contact.email,
        "ville.mattila@example.com",
      );

      clock.set(new Date("2026-12-12T00:00:00+02:00"));
      assert.deepEqual(names(await options(account.ville)), ["Ville"]);
      await assertHidden(account.ville, person.aatu);
      // His former guardian's details are not pre-filled for anyone either.
      assert.equal(
        (await onePerson(account.kaisa, person.aatu)).contact.email,
        "kaisa.nieminen@example.com",
      );
      const { rows } = await db
        .pool()
        .query("SELECT status FROM guardian_delegations WHERE id = $1", [id(4690)]);
      assert.deepEqual(rows, [{ status: "active" }]);
    });

    for (const status of ["pending", "requested", "rejected", "revoked", "expired"]) {
      it(`BR-AUTH-007: a ${status} guardian link gives nothing`, async () => {
        await link(4690, person.ville, person.aatu, status);
        assert.deepEqual(names(await options(account.ville)), ["Ville"]);
        await assertHidden(account.ville, person.aatu);
        assert.deepEqual((await onePerson(account.kaisa, person.aatu)).contact, NONE);
      });
    }
  });

  describe("the options of a person", () => {
    it("BR-REG-005: a guardian may name every club, a Club Representative only their own", async () => {
      await db
        .pool()
        .query("INSERT INTO club_memberships VALUES ($1, $2, $3, false, 'requested')", [
          id(4590),
          person.elias,
          club.jukara,
        ]);
      const byKatja = await onePerson(account.katja, person.elias);
      assert.deepEqual(
        byKatja.clubs.map((each) => each.id),
        [club.tampere, club.jukara],
      );
      assert.equal(byKatja.defaultClubId, null);
      const byMikko = await onePerson(account.mikko, person.elias);
      assert.deepEqual(
        byMikko.clubs.map((each) => each.id),
        [club.tampere],
      );
      assert.equal(byMikko.defaultClubId, club.tampere);
    });

    it("BR-REG-006: only someone who may enter a missing date of birth gets the person's version", async () => {
      const birth = "UPDATE persons SET date_of_birth = $2 WHERE id = $1";
      await db.pool().query(birth, [person.elias, null]);
      try {
        const byMikko = await onePerson(account.mikko, person.elias);
        assert.equal(byMikko.birthYear, null);
        assert.equal(byMikko.personVersion, null);
        assert.ok(byMikko.categories.every(({ eligible }) => eligible !== true));
        assert.equal(byMikko.proposedCategoryId, null);
        // Without a date of birth he counts as a minor, so his guardian still acts for him.
        assert.match((await onePerson(account.katja, person.elias)).personVersion ?? "", /^"\d+"$/);
      } finally {
        await db.pool().query(birth, [person.elias, "2012-04-23"]);
      }
      const complete = await onePerson(account.katja, person.elias);
      assert.equal(complete.birthYear, 2012);
      assert.equal(complete.personVersion, null);
    });

    it("BR-REG-010: existing entries are listed until they are withdrawn", async () => {
      const entries = async () => (await onePerson(account.mikko, person.sofia)).existingEntries;
      const [entry, ...others] = await entries();
      assert.equal(others.length, 0);
      assert.equal(entry?.entryId, id(4710));
      assert.equal(entry.status, "registered");
      assert.equal(entry.weightClass, "-48");
      const status = "UPDATE entries SET status = $2 WHERE id = $1";
      await db.pool().query(status, [id(4710), "withdrawn"]);
      try {
        assert.deepEqual(await entries(), []);
      } finally {
        await db.pool().query(status, [id(4710), "registered"]);
      }
    });

    it("BR-REG-013: a full competition or category would put the entry on the waiting list", async () => {
      const full = await options(account.sanna, "", POHJOINEN);
      assert.equal(full.registrationState, "full");
      assert.ok(full.items.every((item) => item.categories.every((each) => each.wouldWaitlist)));

      const limit =
        "UPDATE categories SET max_entries = $3 WHERE competition_id = $1 AND code = $2";
      await db.pool().query(limit, [TALVIJUDO, "P11", 30]);
      try {
        const found = await options(account.sanna, `?personId=${person.eetu}`);
        const waitlisted = found.items[0]?.categories.filter((each) => each.wouldWaitlist) ?? [];
        assert.deepEqual(
          codes(
            found,
            waitlisted.map(({ categoryId }) => categoryId),
          ),
          ["P11"],
        );
      } finally {
        await db.pool().query(limit, [TALVIJUDO, "P11", null]);
      }
    });
  });

  describe("the request", () => {
    it("answers while registration is closed, and 404 for a draft or an unknown competition", async () => {
      clock.set(new Date("2026-12-02T00:00:00+02:00"));
      assert.equal((await options(account.sanna)).registrationState, "closed");
      for (const competitionId of [ESPOO_DRAFT, id(299), "not-an-id"]) {
        for (const caller of [account.sanna, account.leena, account.kaisa]) {
          assert.equal((await request(caller, "", competitionId)).status, 404);
        }
      }
    });

    it("pages through a club without names in the cursor", async () => {
      const all = names(await options(account.mikko, `?clubId=${club.tampere}`));
      const paged: string[] = [];
      let cursor: string | null = null;
      do {
        const query: string = `?clubId=${club.tampere}&limit=5${cursor ? `&cursor=${cursor}` : ""}`;
        const page = await options(account.mikko, query);
        paged.push(...names(page));
        cursor = page.nextCursor;
        const content = Buffer.from(cursor ?? "", "base64url").toString("utf8");
        for (const name of all) assert.ok(!content.includes(name));
      } while (cursor);
      assert.deepEqual(paged, all);
    });

    it("refuses a malformed query with 400, and a person and a club together with 422", async () => {
      const page = await options(account.mikko, `?clubId=${club.tampere}&limit=5`);
      const forged = Buffer.from(
        JSON.stringify([club.tampere, person.saga, TODAY.getTime()]),
      ).toString("base64url");
      for (const query of [
        "?personId=x",
        "?limit=0",
        "?limit=201",
        "?cursor=x",
        // A cursor of another list, and one naming a person who is not in the list.
        `?cursor=${String(page.nextCursor)}`,
        `?clubId=${club.tampere}&cursor=${forged}`,
      ]) {
        assert.equal((await request(account.mikko, query)).status, 400, query);
      }
      const both = await request(account.mikko, `?personId=${person.onni}&clubId=${club.tampere}`);
      assert.equal(both.status, 422);
    });
  });
});
