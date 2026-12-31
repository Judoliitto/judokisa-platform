// What a delegation gives, for every type and status and around the 18th birthday, at every place
// that decides from one (authorization.md §6.1, hard rule 4). Ville Mattila is the delegate and
// Aatu Mattila the child, who turns 18 on 12.12.2026 (specs/sample-data.md §3).
import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import type { DelegationType } from "@judokisa/authz";
import { createApp } from "../../src/app.ts";
import {
  effectiveDelegation,
  isEffectiveGuardian,
  loadGuardedChildren,
  loadGuardianLinks,
} from "../../src/delegations/effective.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { guardians, registrants } from "../../src/notifications/recipients.ts";
import { ageOn, credentialResolver, finnishToday } from "../../src/principal.ts";
import { routes } from "../../src/routes/index.ts";
import { DELEGATION_STATUSES, insertDelegation } from "../delegation-rows.ts";
import { noticesAfter, recordsByRecipient } from "../notices.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = "2026-11-22T10:00:00+02:00";
const clock = testClock(new Date(TODAY));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const [ville, aatu, katja] = [id(4011), id(4022), id(4015)];
const villeAccount = id(4111);
const [link, entry, competition] = [id(4690), id(4901), id(202)];
const TYPES: DelegationType[] = ["guardian", "coach", "trusted_helper"];

let identity: LocalIdentity;

/** What Ville has over Aatu at each place, all from the database as it is now. */
async function rights() {
  const pool = db.pool();
  const today = finnishToday(clock.now());
  const { accessToken } = await identity.signInAccount(villeAccount);
  const headers = { authorization: `Bearer ${accessToken}` };
  const principal = await credentialResolver({ identity, db: pool, clock })(
    new Request("http://localhost/api/v1/me", { headers }),
  );
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: pool,
      identity,
      transactions: createTransactionRunner(pool),
    },
    logSink: () => undefined,
  });
  const status = async (path: string) =>
    (await app.request(`/api/v1${path}`, { headers })).status === 200;
  const notices = await noticesAfter(pool, clock, { id: "entriesChanged", changed: [entry] }, () =>
    Promise.resolve(),
  );
  return {
    "acts for": principal.kind === "account" && (principal.guardianFor ?? []).includes(aatu),
    "sees the entry": await status(`/entries/${entry}`),
    "may register": await status(
      `/competitions/${competition}/registration-options?personId=${aatu}`,
    ),
    "gives contact details": (await loadGuardianLinks(pool, [aatu], today)).length > 0,
    "is told as a guardian": (await guardians(pool, [entry], today)).length > 0,
    "is told as the registrant": (await registrants(pool, [entry], today)).some(
      (row) => row.guardian,
    ),
    "gets the notice": `account:${villeAccount}` in recordsByRecipient(notices, () => true),
    "is a guardian in a transaction": await isEffectiveGuardian(pool, ville, aatu, today),
  };
}
async function assertRights(expected: boolean, message: string) {
  const found = await rights();
  assert.deepEqual(
    found,
    Object.fromEntries(Object.keys(found).map((place) => [place, expected])),
    message,
  );
}

describe("effective delegations", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, runner);
    // An entry that Ville made as Aatu's guardian.
    await db.pool().query(
      `INSERT INTO entries (id, competition_id, category_id, weight_class, status,
         registered_by_account_id, registered_via, created_at, updated_at)
       SELECT $1, $2, id, '-73', 'registered', $3, 'guardian', $4, $4
         FROM categories WHERE competition_id = $2 AND code = 'M21'`,
      [entry, competition, villeAccount, clock.now()],
    );
    await db.pool().query(
      `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
       VALUES ($1, $1, $2, 1, $3, $3)`,
      [entry, aatu, clock.now()],
    );
  });
  beforeEach(() => {
    clock.set(new Date(TODAY));
  });
  afterEach(async () => {
    await db.pool().query("DELETE FROM delegations WHERE id >= $1", [link]);
    await db.pool().query("UPDATE persons SET date_of_birth = '2008-12-12' WHERE id = $1", [aatu]);
  });

  it("the seed holds the sample guardian links and three pending requests", async () => {
    const { rows } = await db.pool().query<Record<string, unknown>>(
      `SELECT d.type, d.status, count(*)::int AS links,
              bool_and(d.valid_until = p.date_of_birth + interval '18 years') AS until_18
         FROM delegations d JOIN persons p ON p.id = d.subject_person_id
        GROUP BY d.type, d.status ORDER BY d.status`,
    );
    assert.deepEqual(rows, [
      { type: "guardian", status: "active", links: 6, until_18: true },
      { type: "guardian", status: "requested", links: 3, until_18: null },
    ]);
  });

  for (const type of TYPES)
    for (const status of DELEGATION_STATUSES) {
      const gives = type === "guardian" && status === "active";
      it(`BR-AUTH-007, BR-AUTH-009: ${type}, ${status}: ${gives ? "a guardian's rights" : "nothing"}`, async () => {
        await insertDelegation(db.pool(), link, ville, aatu, { type, status });
        await assertRights(gives, `${type} ${status}`);
      });
    }

  it("BR-AUTH-009: a coach link beside another person's guardian link gives nothing", async () => {
    await insertDelegation(db.pool(), link, ville, aatu, { type: "coach" });
    await insertDelegation(db.pool(), id(4691), katja, aatu);
    const today = finnishToday(clock.now());
    assert.deepEqual(await loadGuardedChildren(db.pool(), ville, today), []);
    assert.deepEqual(await loadGuardianLinks(db.pool(), [aatu], today), [
      { childId: aatu, guardianId: katja },
    ]);
  });

  it("BR-AUTH-008: ends at 00:00 Finnish time on the 18th birthday, although the link is active", async () => {
    await insertDelegation(db.pool(), link, ville, aatu);
    clock.set(new Date("2026-12-11T23:59:59.999+02:00"));
    await assertRights(true, "the last moment");
    clock.set(new Date("2026-12-12T00:00:00+02:00"));
    await assertRights(false, "the birthday");
  });

  it("BR-AUTH-008: the date of birth decides, not the stored valid_until", async () => {
    await insertDelegation(db.pool(), link, ville, aatu);
    const validUntil = (date: string) =>
      db.pool().query("UPDATE delegations SET valid_until = $2 WHERE id = $1", [link, date]);
    await validUntil("2026-01-01");
    await assertRights(true, "17, valid_until has passed");
    await validUntil("2040-01-01");
    clock.set(new Date("2026-12-12T00:00:00+02:00"));
    await assertRights(false, "18, valid_until has not passed");
  });

  it("authorization.md §7: a child without a date of birth counts as a minor", async () => {
    await insertDelegation(db.pool(), link, ville, aatu);
    await db.pool().query("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [aatu]);
    clock.set(new Date("2036-01-01T10:00:00+02:00"));
    await assertRights(true, "unknown");
  });

  it("Q42: the condition in SQL agrees with ageOn on every type, also for a leap day", async () => {
    const births = ["2004-02-28", "2004-02-29", "2004-03-01", "2008-12-12", null];
    const days = [
      ...["2022-02-27", "2022-02-28", "2022-03-01", "2022-03-02"],
      ...["2024-02-29", "2026-12-11", "2026-12-12", "2026-12-13"],
    ];
    const names = { link: "d", subject: "c", today: "$2" } as const;
    for (const type of TYPES)
      for (const today of days) {
        const { rows } = await db.pool().query<{ birth: string | null; effective: boolean }>(
          `SELECT c.date_of_birth::text AS birth,
                  COALESCE(${effectiveDelegation(type, names)}, false) AS effective
             FROM unnest($1::date[]) AS c (date_of_birth),
                  (SELECT '${type}' AS type, 'active' AS status) d`,
          type === "coach" ? [births] : [births, today],
        );
        assert.equal(rows.length, births.length);
        for (const { birth, effective } of rows) {
          const adult = (ageOn(birth, today) ?? 0) >= 18;
          const expected = { guardian: !adult, coach: true, trusted_helper: adult }[type];
          assert.equal(effective, expected, `${type}, born ${String(birth)}, on ${today}`);
        }
      }
  });
});
