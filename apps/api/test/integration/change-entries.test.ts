// updateEntry, withdrawEntry, promoteEntry and automatic promotion from the waiting list on the seeded database, through
// the real sign-in and authorization layer. "Today" is 22.11.2026 unless a test says otherwise.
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
  type RetryInfo,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import type { ManagedCompetition } from "../../src/competitions/management.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import type { NotificationMessage } from "../../src/notifications/message.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import type { EntryView } from "../../src/registration/entry-view.ts";
import { routes } from "../../src/routes/index.ts";
import { recordsByRecipient } from "../notices.ts";
import { testIntegrations } from "../services.ts";
import { insertDelegation, setDelegationStatus } from "../delegation-rows.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";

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
  noora: id(4131),
  riku: id(4133),
};
const person = { eetu: id(4001), sofia: id(4027), aatu: id(4022) };
const club = { tampere: id(1122), jukara: id(1134) };
const TALVIJUDO = id(202);
const POHJOINEN = id(204);
const SAVO = id(207);
/** Categories of Tampereen Talvijudo 2026. */
const category = { P13: id(40205), P11: id(40206), T18: id(40209), T15: id(40210) };
/** Categories of Pohjoisen Judokisat 2027. */
const north = { M: id(40401), N: id(40407), T15: id(40410) };
/** Seeded entries. The waiting list of Pohjoisen Judokisat is in its order. */
const entries = { sofia: id(4710), ainoSavo: id(4711), noora: id(4712), joel: id(4713) };
const queue = { riku: id(4720), anni: id(4721), iida: id(4722), tero: id(4723) };
const waitingList = [4720, 4721, 4722, 4723, 4724, 4725].map(id);
const CONTACT = "koti@example.com";

const RESTORED = [
  "competitions",
  "categories",
  "entries",
  "entry_participants",
  "entry_extra_values",
  "extra_field_definitions",
  "delegations",
  "person_club_blocks",
  "persons",
  "competition_staff",
];

let identity: LocalIdentity;
let transactions: TransactionRunner;
let logs: string[] = [];
let sent: NotificationMessage[] = [];

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}

interface Send {
  /** The caller's version. By default the current one. */
  ifMatch?: string | null;
  runner?: TransactionRunner;
  key?: string;
}
async function send(
  accountId: string,
  method: string,
  path: string,
  body: unknown,
  { ifMatch = null, runner = transactions, key }: Send = {},
) {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      notifications: createNotifications({
        clock,
        delivery: {
          enqueue: (_tx, _event, messages) => {
            sent.push(...messages);
            return Promise.resolve();
          },
        },
      }),
      clock,
      db: db.pool(),
      identity,
      transactions: runner,
    },
    logSink: (line) => logs.push(line),
  });
  const { accessToken } = await identity.signInAccount(accountId);
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(ifMatch === null ? {} : { "if-match": ifMatch }),
      ...(key === undefined ? {} : { "idempotency-key": key }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function versionOf(table: "entries" | "competitions" | "categories", recordId: string) {
  const [row] = await query<{ updated_at: Date }>(`SELECT updated_at FROM ${table} WHERE id = $1`, [
    recordId,
  ]);
  return `"${String(row?.updated_at.getTime())}"`;
}
async function update(accountId: string, entryId: string, patch: unknown, options: Send = {}) {
  const ifMatch = await versionOf("entries", entryId);
  return send(accountId, "PATCH", `/entries/${entryId}`, patch, { ifMatch, ...options });
}
async function withdraw(accountId: string, entryId: string, options: Send = {}) {
  const ifMatch = await versionOf("entries", entryId);
  return send(accountId, "POST", `/entries/${entryId}/withdraw`, undefined, {
    ifMatch,
    ...options,
  });
}
/** By the Administrator, unless another caller is given. */
async function changeSettings(
  patch: Record<string, unknown>,
  { accountId = account.kaisa, ...options }: Send & { accountId?: string } = {},
) {
  const ifMatch = await versionOf("competitions", POHJOINEN);
  return send(accountId, "PATCH", `/competitions/${POHJOINEN}/settings`, patch, {
    ifMatch,
    ...options,
  });
}
async function promote(accountId: string, entryId: string, options: Send = {}) {
  const ifMatch = await versionOf("entries", entryId);
  return send(accountId, "POST", `/entries/${entryId}/promote`, undefined, { ifMatch, ...options });
}
async function saved(response: Response): Promise<EntryView> {
  const text = await response.text();
  assert.equal(response.status, 200, text);
  const entry = JSON.parse(text) as EntryView;
  assert.equal(response.headers.get("etag"), entry.version);
  return entry;
}
async function refused(response: Response) {
  const body = (await response.json()) as { code: string; errors?: unknown };
  return [response.status, body.code, ...(body.errors ? [body.errors] : [])];
}
async function register(
  accountId: string,
  competitionId: string,
  entry: Record<string, unknown>,
  runner = transactions,
) {
  const response = await send(
    accountId,
    "POST",
    `/competitions/${competitionId}/entries`,
    { entries: [{ contactEmail: CONTACT, ...entry }] },
    { key: randomUUID(), runner },
  );
  assert.equal(response.status, 200);
  const { results } = (await response.json()) as { results: { id: string; status: string }[] };
  assert.ok(results[0]?.id, JSON.stringify(results));
  return results[0];
}
const eetu = { personId: person.eetu, clubId: club.jukara };
/** Eetu in P11 of Tampereen Talvijudo, by Sanna. */
async function registerEetu() {
  const { id: entryId } = await register(account.sanna, TALVIJUDO, {
    ...eetu,
    categoryId: category.P11,
    weightClass: "-30",
  });
  sent = [];
  return entryId;
}

const statuses = async (ids: readonly string[]) => {
  const rows = await query<{ id: string; status: string }>(
    "SELECT id, status FROM entries WHERE id = ANY($1::uuid[])",
    [ids],
  );
  return ids.map((entryId) => rows.find((row) => row.id === entryId)?.status);
};
const promoted = async () => {
  const all = await statuses(waitingList);
  return waitingList.filter((_, index) => all[index] === "registered");
};
async function count(table: "competitions" | "categories", recordId: string) {
  const [row] = await query<{ registered_count: number }>(
    `SELECT registered_count FROM ${table} WHERE id = $1`,
    [recordId],
  );
  return row?.registered_count;
}
const set = (competitionId: string, assignments: string) =>
  query(`UPDATE competitions SET ${assignments} WHERE id = $1`, [competitionId]);
const limitCategory = (categoryId: string, max: number) =>
  query("UPDATE categories SET max_entries = $2 WHERE id = $1", [categoryId, max]);
const messages = (notificationId: string) =>
  recordsByRecipient(
    sent.filter((message) => message.notificationId === notificationId),
    (records) => records,
  );
const audits = async (action: string) =>
  (
    await query<{
      entity_id: string;
      actor_account_id: string;
      on_behalf_of_person_id: string | null;
      via: string | null;
      before: string;
      after: string;
    }>("SELECT * FROM audit_entries WHERE action = $1 ORDER BY id", [action])
  ).map((row) => ({
    entityId: row.entity_id,
    actor: row.actor_account_id,
    onBehalfOf: row.on_behalf_of_person_id,
    via: row.via,
    before: JSON.parse(row.before) as unknown,
    after: JSON.parse(row.after) as unknown,
  }));

/** Both transactions take their snapshot, on separate connections, before either writes. */
function race(competitionId: string, retries: RetryInfo[]): TransactionRunner {
  const runner = createTransactionRunner(db.pool(), { onRetry: (info) => retries.push(info) });
  const ready = Promise.withResolvers<undefined>();
  let started = 0;
  return {
    write: (name, change) =>
      runner.write(name, async (tx) => {
        if (started < 2) {
          await tx.query("SELECT id FROM competitions WHERE id = $1", [competitionId]);
          if (++started === 2) ready.resolve(undefined);
          await ready.promise;
        }
        return change(tx);
      }),
  };
}

describe("changing, withdrawing and promoting entries", () => {
  let seeded: Record<string, unknown>[] = [];
  /** Counts minus registered rows: the seed's counts include entries that don't exist as rows. */
  const countDifferences = () =>
    query(
      `SELECT c.id, c.registered_count - (SELECT count(*)::int FROM entries e
                WHERE e.competition_id = c.id AND e.status = 'registered') AS difference
         FROM competitions c
       UNION ALL
       SELECT k.id, k.registered_count - (SELECT count(*)::int FROM entries e
                WHERE e.category_id = k.id AND e.status = 'registered')
         FROM categories k ORDER BY id`,
    );

  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    await query("UPDATE accounts SET persona_shortcut = true WHERE id = ANY($1::uuid[])", [
      [account.noora, account.riku],
    ]);
    await snapshotTables(db.pool(), RESTORED);
    seeded = await countDifferences();
  });
  beforeEach(() => {
    clock.set(TODAY);
    logs = [];
    sent = [];
  });
  afterEach(async () => {
    // Hard rule 2: identifiers and codes only.
    const personal = /@|040 000|koti|Sanna|Lehtinen|Eetu|Iida|Aino|Sofia|Noora|Riku|vegaani/;
    const audited = await query("SELECT before, after FROM audit_entries");
    assert.ok(logs.length > 0);
    assert.doesNotMatch(logs.join("\n"), personal);
    assert.doesNotMatch(JSON.stringify(audited), personal);
    // The cached counts always follow the entries.
    assert.deepEqual(await countDifferences(), seeded);
    await restoreTables(db.pool(), RESTORED);
    await query("DELETE FROM audit_entries");
    await query("DELETE FROM competition_creation_results");
  });

  describe("AC-REG-013 — Automatic promotion", () => {
    it("AC-REG-013: Noora withdraws, Riku gets the place and Iida is 2nd", async () => {
      const versions = await Promise.all([
        versionOf("competitions", POHJOINEN),
        versionOf("categories", north.N),
      ]);
      const entry = await saved(await withdraw(account.noora, entries.noora));
      assert.equal(entry.status, "withdrawn");
      assert.deepEqual(await promoted(), [queue.riku]);
      assert.equal(await count("competitions", POHJOINEN), 180);
      assert.equal(await count("categories", north.N), 7);
      assert.equal(await count("categories", north.M), 15);
      // Only counts changed: the managers' versions stay valid.
      assert.deepEqual(
        [await versionOf("competitions", POHJOINEN), await versionOf("categories", north.N)],
        versions,
      );

      const iida = await saved(await update(account.sanna, queue.iida, { contactPhone: null }));
      assert.equal(iida.status, "waitlisted");
      assert.equal(iida.queuePosition, 2);

      const list = await send(
        account.sanna,
        "GET",
        `/competitions/${POHJOINEN}/competitors`,
        undefined,
      );
      const { categories } = (await list.json()) as { categories: { waitlistedCount: number }[] };
      assert.equal(
        categories.reduce((sum, { waitlistedCount }) => sum + waitlistedCount, 0),
        5,
      );

      assert.deepEqual(messages("entriesPromoted"), {
        [`account:${account.riku}`]: { entryId: [queue.riku] },
      });
      assert.deepEqual(await audits("entry_promoted"), [
        {
          entityId: queue.riku,
          actor: account.noora,
          onBehalfOf: null,
          via: null,
          before: { status: "waitlisted" },
          after: { status: "registered" },
        },
      ]);
      const [riku] = await query("SELECT waitlisted_at, updated_at FROM entries WHERE id = $1", [
        queue.riku,
      ]);
      assert.deepEqual(riku, { waitlisted_at: null, updated_at: TODAY });
    });

    it("BR-REG-015: an entry whose category is full is passed over", async () => {
      await limitCategory(north.M, 14);
      await saved(await withdraw(account.noora, entries.noora));
      assert.deepEqual(await promoted(), [queue.anni]);
    });

    it("BR-REG-015: entries that joined at the same moment go in the order of their IDs", async () => {
      await query("UPDATE entries SET waitlisted_at = $1 WHERE status = 'waitlisted'", [TODAY]);
      await saved(await withdraw(account.noora, entries.noora));
      assert.deepEqual(await promoted(), [queue.riku]);
    });

    for (const [name, assignments] of [
      ["in manual mode", "waitlist_promotion = 'manual'"],
      [
        "from the minute after the changes deadline on",
        "changes_allowed_until = '2026-11-22T07:59:00Z'",
      ],
    ] as const)
      it(`BR-REG-015: nobody is promoted ${name}`, async () => {
        await set(POHJOINEN, assignments);
        await saved(await withdraw(account.kaisa, entries.noora));
        assert.deepEqual(await promoted(), []);
        assert.equal(await count("competitions", POHJOINEN), 179);
      });

    it("BR-REG-015: a place freed in the deadline's own minute is filled", async () => {
      await set(POHJOINEN, "changes_allowed_until = '2026-12-05T23:59:00+02:00'");
      clock.set(new Date("2026-12-05T23:59:59.5+02:00"));
      await saved(await withdraw(account.noora, entries.noora));
      assert.deepEqual(await promoted(), [queue.riku]);
    });

    it("BR-REG-015: leaving the waiting list frees no place", async () => {
      const entry = await saved(await withdraw(account.riku, queue.riku));
      assert.equal(entry.status, "withdrawn");
      assert.equal(entry.queuePosition, null);
      assert.deepEqual(await promoted(), []);
      assert.equal(await count("competitions", POHJOINEN), 180);
    });

    it("BR-REG-015: a raised competition capacity promotes that many, with one notification event", async () => {
      const raise = async (maxEntries: number | null) => {
        const response = await send(
          account.kaisa,
          "PATCH",
          `/competitions/${POHJOINEN}/settings`,
          { maxEntries },
          { ifMatch: await versionOf("competitions", POHJOINEN) },
        );
        const text = await response.text();
        assert.equal(response.status, 200, text);
        return count("competitions", POHJOINEN);
      };
      assert.equal(await raise(183), 183);
      assert.deepEqual(await promoted(), [queue.riku, queue.anni, queue.iida]);
      assert.deepEqual(messages("entriesPromoted")[`account:${account.riku}`], {
        entryId: [queue.riku],
      });
      assert.equal(await raise(181), 183);
      assert.equal(await raise(null), 186);
      assert.deepEqual(await promoted(), waitingList);
    });

    it("BR-REG-015: a raised category capacity promotes only within that category", async () => {
      await set(POHJOINEN, "max_entries = NULL");
      await limitCategory(north.M, 14);
      await limitCategory(north.N, 8);
      const response = await send(
        account.kaisa,
        "PATCH",
        `/categories/${north.M}`,
        { maxEntries: 16 },
        { ifMatch: await versionOf("categories", north.M) },
      );
      const text = await response.text();
      assert.equal(response.status, 200, text);
      assert.equal((JSON.parse(text) as { registeredCount: number }).registeredCount, 16);
      // Riku and Tero in M; Iida's T15 has no limit, so she had a place waiting too.
      assert.deepEqual(await promoted(), [queue.riku, queue.iida, queue.tero]);
    });

    it("BR-REG-014: a new entry can't take the place that a withdrawal frees", async () => {
      const retries: RetryInfo[] = [];
      const runner = race(POHJOINEN, retries);
      const [withdrawal, added] = await Promise.all([
        withdraw(account.noora, entries.noora, { runner }),
        register(
          account.sanna,
          POHJOINEN,
          { ...eetu, categoryId: id(40406), weightClass: "-30" },
          runner,
        ),
      ]);
      await saved(withdrawal);
      assert.equal(added.status, "waitlisted");
      assert.deepEqual(await promoted(), [queue.riku]);
      assert.equal(await count("competitions", POHJOINEN), 180);
      assert.equal(retries.length, 1);
    });

    it("BR-REG-014: a new entry can't take the place that a raised capacity gives", async () => {
      const retries: RetryInfo[] = [];
      const runner = race(POHJOINEN, retries);
      const ifMatch = await versionOf("competitions", POHJOINEN);
      const [raised, added] = await Promise.all([
        send(
          account.kaisa,
          "PATCH",
          `/competitions/${POHJOINEN}/settings`,
          { maxEntries: 181 },
          { ifMatch, runner },
        ),
        register(
          account.sanna,
          POHJOINEN,
          { ...eetu, categoryId: id(40406), weightClass: "-30" },
          runner,
        ),
      ]);
      assert.equal(raised.status, 200);
      assert.equal(added.status, "waitlisted");
      assert.deepEqual(await promoted(), [queue.riku]);
      assert.equal(await count("competitions", POHJOINEN), 181);
      assert.equal(retries.length, 1);
    });

    it("BR-REG-014: the first in the queue leaves while a place is freed", async () => {
      const runner = race(POHJOINEN, []);
      const [first, second] = await Promise.all([
        withdraw(account.noora, entries.noora, { runner }),
        withdraw(account.riku, queue.riku, { runner }),
      ]);
      await saved(first);
      // Either Riku left first, or he was promoted first and his version is old.
      if (second.status === 200) assert.deepEqual(await promoted(), [queue.anni]);
      else {
        assert.deepEqual(await refused(second), [412, "version_mismatch"]);
        assert.deepEqual(await promoted(), [queue.riku]);
      }
      assert.equal(await count("competitions", POHJOINEN), 180);
    });
  });

  describe("BR-REG-015 — A settings change makes promotion automatic", () => {
    const PASSED = "2026-11-22T07:00:00.000Z";
    const LATER = "2026-11-30T21:59:00.000Z";
    /** Pohjoisen Judokisat with free places that nobody was promoted to. */
    const withRoom = (free: number, assignments: string) =>
      set(POHJOINEN, `max_entries = registered_count + ${String(free)}, ${assignments}`);
    const MANUAL = "waitlist_promotion = 'manual'";
    const CHANGES_PASSED = `registration_closes_at = '${PASSED}', changes_allowed_until = '${PASSED}'`;
    const CLOSED = `registration_closes_at = '${PASSED}', changes_allowed_until = NULL`;

    async function changed(
      patch: Record<string, unknown>,
      options?: Send & { accountId?: string },
    ) {
      const response = await changeSettings(patch, options);
      const text = await response.text();
      assert.equal(response.status, 200, text);
      const competition = JSON.parse(text) as ManagedCompetition;
      // The answer is the competition after the promotion, at its saved version.
      assert.equal(response.headers.get("etag"), competition.version);
      assert.equal(competition.version, await versionOf("competitions", POHJOINEN));
      for (const each of competition.categories)
        assert.equal(each.registeredCount, await count("categories", each.id));
      return competition;
    }

    for (const [name, assignments, patch] of [
      ["manual mode is switched to automatic", MANUAL, { waitlistPromotion: "automatic" }],
      ["a passed changes deadline moves later", CHANGES_PASSED, { changesAllowedUntil: LATER }],
      [
        "registration closes later and there is no changes deadline",
        CLOSED,
        { registrationClosesAt: LATER },
      ],
      [
        "both the mode and the passed deadline change",
        `${MANUAL}, ${CHANGES_PASSED}`,
        { waitlistPromotion: "automatic", changesAllowedUntil: LATER },
      ],
    ] as const)
      it(`BR-REG-015: free places are filled in queue order when ${name}`, async () => {
        await withRoom(2, assignments);
        await changed(patch);
        assert.deepEqual(await promoted(), [queue.riku, queue.anni]);
        assert.equal(await count("competitions", POHJOINEN), 182);

        const told = messages("entriesPromoted");
        assert.deepEqual(told[`account:${account.riku}`], { entryId: [queue.riku] });
        assert.deepEqual(
          Object.values(told)
            .flatMap(({ entryId }) => entryId ?? [])
            .filter((entryId) => entryId !== queue.riku && entryId !== queue.anni),
          [],
        );
        assert.deepEqual(
          (await audits("entry_promoted")).toSorted((a, b) => a.entityId.localeCompare(b.entityId)),
          [queue.riku, queue.anni].map((entityId) => ({
            entityId,
            actor: account.kaisa,
            onBehalfOf: null,
            via: null,
            before: { status: "waitlisted" },
            after: { status: "registered" },
          })),
        );
        const [audit, ...others] = await audits("competition_settings_changed");
        assert.deepEqual([audit?.entityId, audit?.after, others], [POHJOINEN, patch, []]);
      });

    it("BR-REG-015: a deadline moved later counts as passed only after its own minute", async () => {
      const deadline = "'2026-11-28T23:59:00+02:00'";
      const closing = `registration_closes_at = ${deadline}, changes_allowed_until = ${deadline}`;
      await withRoom(2, closing);
      // Promotion was automatic already, so the change doesn't make it so.
      clock.set(new Date("2026-11-28T23:59:59.5+02:00"));
      await changed({ changesAllowedUntil: LATER });
      assert.deepEqual(await promoted(), []);

      await set(POHJOINEN, closing);
      clock.set(new Date("2026-11-29T00:00:00+02:00"));
      await changed({ changesAllowedUntil: LATER });
      assert.deepEqual(await promoted(), [queue.riku, queue.anni]);
    });

    it("BR-REG-015: an entry whose category is full is passed over", async () => {
      await withRoom(2, MANUAL);
      await limitCategory(north.M, 14);
      await changed({ waitlistPromotion: "automatic" });
      assert.deepEqual(await promoted(), [queue.anni, queue.iida]);
      assert.equal(await count("categories", north.M), 14);
    });

    it("BR-REG-015: the free places are filled also when a Competition Manager makes the change", async () => {
      await withRoom(1, MANUAL);
      await query(
        `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
         VALUES ($1, $2, $3, 'competition_manager', false)`,
        [randomUUID(), account.heidi, POHJOINEN],
      );
      await changed({ waitlistPromotion: "automatic" }, { accountId: account.heidi });
      assert.deepEqual(await promoted(), [queue.riku]);
      assert.deepEqual(
        (await audits("entry_promoted")).map(({ entityId, actor }) => [entityId, actor]),
        [[queue.riku, account.heidi]],
      );
    });

    it("BR-REG-015: a full competition promotes nobody", async () => {
      await withRoom(0, MANUAL);
      await changed({ waitlistPromotion: "automatic" });
      assert.deepEqual(await promoted(), []);
    });

    for (const [name, assignments, patch] of [
      [
        "the deadline moves later in manual mode",
        `${MANUAL}, ${CHANGES_PASSED}`,
        { changesAllowedUntil: LATER },
      ],
      ["the capacity is raised in manual mode", MANUAL, { maxEntries: 190 }],
      [
        "the mode is switched after the deadline",
        `${MANUAL}, ${CHANGES_PASSED}`,
        { waitlistPromotion: "automatic" },
      ],
      [
        "the deadline moves but is still in the past",
        CHANGES_PASSED,
        { changesAllowedUntil: "2026-11-22T07:30:00.000Z" },
      ],
      [
        "registration closes later but the changes deadline has passed",
        `registration_closes_at = '2026-11-22T06:00:00Z', changes_allowed_until = '${PASSED}'`,
        { registrationClosesAt: PASSED },
      ],
      [
        "automatic promotion is switched to manual",
        "waitlist_promotion = 'automatic'",
        { waitlistPromotion: "manual" },
      ],
      [
        "only the name changes in automatic mode",
        "waitlist_promotion = 'automatic'",
        { name: "Pohjoisen Judokisat" },
      ],
      ["only the name changes in manual mode", MANUAL, { name: "Pohjoisen Judokisat" }],
      ["only the name changes after the deadline", CHANGES_PASSED, { name: "Pohjoisen Judokisat" }],
      [
        "the competition is cancelled",
        `${MANUAL}, status = 'cancelled'`,
        { waitlistPromotion: "automatic" },
      ],
    ] as const)
      it(`BR-REG-015: nobody is promoted when ${name}`, async () => {
        await withRoom(2, assignments);
        await changed(patch);
        assert.deepEqual(await promoted(), []);
        assert.equal(await count("competitions", POHJOINEN), 180);
        assert.deepEqual(messages("entriesPromoted"), {});
        assert.deepEqual(await audits("entry_promoted"), []);
      });

    it("BR-REG-014: a new entry and the switch to automatic can't both take the last place", async () => {
      await withRoom(1, MANUAL);
      const retries: RetryInfo[] = [];
      const runner = race(POHJOINEN, retries);
      const [, added] = await Promise.all([
        changed({ waitlistPromotion: "automatic" }, { runner }),
        register(
          account.sanna,
          POHJOINEN,
          { ...eetu, categoryId: id(40406), weightClass: "-30" },
          runner,
        ),
      ]);
      // Whoever commits first gets the place (Q128).
      assert.deepEqual(await promoted(), added.status === "waitlisted" ? [queue.riku] : []);
      assert.equal(await count("competitions", POHJOINEN), 181);
      assert.equal(retries.length, 1);
    });

    it("BR-REG-014: a promotion by hand and the switch to automatic can't both take the last place", async () => {
      await withRoom(1, MANUAL);
      const retries: RetryInfo[] = [];
      const runner = race(POHJOINEN, retries);
      const [, byHand] = await Promise.all([
        changed({ waitlistPromotion: "automatic" }, { runner }),
        promote(account.kaisa, queue.iida, { runner }),
      ]);
      if (byHand.status === 200) assert.deepEqual(await promoted(), [queue.iida]);
      else {
        assert.equal(byHand.status, 409);
        assert.deepEqual(await promoted(), [queue.riku]);
      }
      assert.equal(await count("competitions", POHJOINEN), 181);
      assert.equal((await audits("entry_promoted")).length, 1);
      assert.equal(retries.length, 1);
    });

    it("BR-REG-014: a place freed while the mode is switched is filled as well", async () => {
      await withRoom(1, MANUAL);
      const retries: RetryInfo[] = [];
      const runner = race(POHJOINEN, retries);
      const [, withdrawal] = await Promise.all([
        changed({ waitlistPromotion: "automatic" }, { runner }),
        withdraw(account.noora, entries.noora, { runner }),
      ]);
      await saved(withdrawal);
      assert.deepEqual(await promoted(), [queue.riku, queue.anni]);
      assert.equal(await count("competitions", POHJOINEN), 181);
      assert.equal(retries.length, 1);
    });

    it("AC-DEV-005: a forced conflict is retried, and each place is filled once", async () => {
      await withRoom(1, MANUAL);
      const runner = createTransactionRunner(db.pool(), {
        forcedConflicts: ["competition.edit_settings"],
      });
      await changed({ waitlistPromotion: "automatic" }, { runner });
      assert.deepEqual(await promoted(), [queue.riku]);
      assert.equal((await audits("entry_promoted")).length, 1);
    });
  });

  describe("AC-REG-014 — Changing after the deadlines", () => {
    it("AC-REG-014: on 6.12. the weight class is closed, the contact phone is not", async () => {
      const entryId = await registerEetu();
      clock.set(new Date("2026-12-06T10:00:00+02:00"));
      const change = { weightClass: "-34" };
      assert.deepEqual(await refused(await update(account.sanna, entryId, change)), [
        409,
        "changes_closed",
      ]);
      // One closed field refuses the whole request.
      const both = { ...change, contactPhone: "040 000 0001" };
      assert.deepEqual(await refused(await update(account.sanna, entryId, both)), [
        409,
        "changes_closed",
      ]);
      const phone = { contactPhone: " 040 000 0001 " };
      const entry = await saved(await update(account.sanna, entryId, phone));
      assert.deepEqual(entry.contact, { email: CONTACT, phone: "040 000 0001" });
      assert.equal(entry.weightClass, "-30");
      assert.equal(entry.canChangeCategory, false);
      assert.equal(entry.canChangeContact, true);
      assert.equal(entry.canWithdraw, false);
      assert.deepEqual(messages("entriesChanged")[`account:${account.sanna}`], {
        changedEntryId: [entryId],
      });
      assert.deepEqual(await audits("entry_changed"), [
        {
          entityId: entryId,
          actor: account.sanna,
          onBehalfOf: person.eetu,
          via: "guardian",
          before: { categoryId: category.P11, weightClass: "-30" },
          after: {
            categoryId: category.P11,
            weightClass: "-30",
            fields: ["contactPhone"],
            warningsAccepted: false,
          },
        },
      ]);
    });

    it("BR-REG-017: the deadline's own minute is open, the next is closed", async () => {
      const entryId = await registerEetu();
      clock.set(new Date("2026-12-05T23:59:59.5+02:00"));
      const entry = await saved(await update(account.sanna, entryId, { weightClass: "-34" }));
      assert.equal(entry.weightClass, "-34");
      clock.set(new Date("2026-12-06T00:00:00+02:00"));
      assert.deepEqual(
        await refused(await update(account.sanna, entryId, { weightClass: "-30" })),
        [409, "changes_closed"],
      );
    });

    it("BR-REG-017: contact details are open through the last competition day, Finnish time", async () => {
      const entryId = await registerEetu();
      clock.set(new Date("2026-12-12T23:59:59+02:00"));
      await saved(await update(account.sanna, entryId, { contactPhone: null }));
      clock.set(new Date("2026-12-13T00:00:00+02:00"));
      assert.deepEqual(
        await refused(await update(account.sanna, entryId, { contactPhone: null })),
        [409, "competition_ended"],
      );
    });

    it("BR-REG-103: the deadlines don't bind an Administrator", async () => {
      const entryId = await registerEetu();
      clock.set(new Date("2026-12-06T10:00:00+02:00"));
      await saved(await update(account.kaisa, entryId, { weightClass: "-34" }));
      assert.equal((await saved(await withdraw(account.kaisa, entryId))).status, "withdrawn");
      // The managers are told only of withdrawals by the registrant side.
      assert.deepEqual(messages("entriesWithdrawnLate"), {});
    });
  });

  describe("changing the category", () => {
    it("moves the place, and the whole entry is returned", async () => {
      const entryId = await registerEetu();
      // Eetu is a year too young for P13.
      const patch = {
        categoryId: category.P13,
        weightClass: "-34",
        contactPhone: "040 000 0001",
        acceptWarnings: true,
      };
      const entry = await saved(await update(account.sanna, entryId, patch));
      assert.deepEqual(entry, {
        id: entryId,
        version: await versionOf("entries", entryId),
        competitionId: TALVIJUDO,
        categoryId: category.P13,
        weightClass: "-34",
        status: "registered",
        clubId: club.jukara,
        participants: [
          {
            personId: person.eetu,
            position: 1,
            clubId: club.jukara,
            firstName: "Eetu",
            lastName: "Lehtinen",
            nationality: "FIN",
          },
        ],
        competition: {
          id: TALVIJUDO,
          slug: "tampereen-talvijudo-2026",
          name: "Tampereen Talvijudo 2026",
          city: "Tampere",
          startsOn: "2026-12-12",
          endsOn: "2026-12-12",
          status: "published",
          changesAllowedUntil: "2026-12-05T21:59:00.000Z",
        },
        category: {
          id: category.P13,
          code: "P13",
          name: { fi: "U13 pojat", en: "U13 boys" },
          entryType: "individual",
        },
        club: { id: club.jukara, name: "Vantaan Jukara" },
        queuePosition: null,
        registeredBy: { name: "Sanna Lehtinen", via: "guardian" },
        warnings: [{ code: "age_ineligible", params: { minAge: 11, maxAge: 13, year: 2026 } }],
        canChangeCategory: true,
        canChangeContact: true,
        canWithdraw: true,
        contact: { email: CONTACT, phone: "040 000 0001" },
        extraValues: [],
      });
      assert.equal(await count("categories", category.P11), 30);
      assert.equal(await count("categories", category.P13), 33);
      assert.equal(await count("competitions", TALVIJUDO), 232);
    });

    it("BR-REG-018: a full category is 409, also as a dry run and for an Administrator", async () => {
      await limitCategory(category.T18, 12);
      const patch = { categoryId: category.T18 };
      const path = `/entries/${entries.sofia}?dryRun=true`;
      const ifMatch = await versionOf("entries", entries.sofia);
      for (const response of [
        await update(account.mikko, entries.sofia, patch),
        await update(account.kaisa, entries.sofia, patch),
        await send(account.mikko, "PATCH", path, patch, { ifMatch }),
      ])
        assert.deepEqual(await refused(response), [409, "category_full"]);
      assert.deepEqual(await statuses([entries.sofia]), ["registered"]);
    });

    it("BR-REG-015: the old place goes to the waiting list", async () => {
      await limitCategory(north.N, 8);
      await limitCategory(north.M, 14);
      // Noora moves to N21; Anni is the first who waits for N.
      const patch = { categoryId: id(40408), acceptWarnings: true };
      await set(POHJOINEN, "max_entries = 181");
      await query("DELETE FROM entries WHERE id = $1", [queue.iida]);
      await saved(await update(account.noora, entries.noora, patch));
      assert.deepEqual(await promoted(), [queue.anni]);
      assert.equal(await count("categories", north.N), 8);
    });

    it("BR-REG-015: a waitlisted entry that moves to a category with room is registered", async () => {
      await set(POHJOINEN, "max_entries = NULL");
      await limitCategory(north.M, 14);
      await limitCategory(north.N, 8);
      await limitCategory(north.T15, 14);
      const patch = { categoryId: id(40409), weightClass: "-44" };
      const entry = await saved(await update(account.sanna, queue.iida, patch));
      assert.equal(entry.status, "registered");
      assert.equal(entry.queuePosition, null);
      assert.deepEqual(await promoted(), [queue.iida]);
    });

    it("BR-REG-018: of two simultaneous moves one gets the last place of the category", async () => {
      const first = await registerEetu();
      const { id: second } = await register(account.jari, TALVIJUDO, {
        personId: id(4005),
        clubId: null,
        categoryId: id(40201),
        weightClass: "-90",
      });
      // Any category will do: U21 men has one place left.
      await limitCategory(id(40202), 19);
      const runner = race(TALVIJUDO, []);
      const patch = { categoryId: id(40202), weightClass: "-60", acceptWarnings: true };
      const responses = await Promise.all([
        update(account.sanna, first, patch, { runner }),
        update(account.jari, second, patch, { runner }),
      ]);
      assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
      assert.equal(await count("categories", id(40202)), 19);
    });

    it("BR-REG-010: a category the person is already in is 409", async () => {
      await register(account.mikko, TALVIJUDO, {
        personId: person.sofia,
        clubId: club.tampere,
        categoryId: category.T18,
        weightClass: "-48",
      });
      const patch = { categoryId: category.T18 };
      assert.deepEqual(await refused(await update(account.mikko, entries.sofia, patch)), [
        409,
        "already_entered",
      ]);
    });

    it("BR-REG-007: an ineligible new category needs an accepted warning", async () => {
      const entryId = await registerEetu();
      const patch = { categoryId: category.T15, weightClass: "-44" };
      const [status, code, errors] = await refused(await update(account.sanna, entryId, patch));
      assert.deepEqual([status, code], [422, "eligibility_warning"]);
      assert.deepEqual(errors, [
        {
          pointer: "/categoryId",
          code: "age_ineligible",
          params: { minAge: 13, maxAge: 15, year: 2026 },
        },
        { pointer: "/categoryId", code: "gender_ineligible", params: { gender: "women" } },
      ]);
      const accepted = { ...patch, acceptWarnings: true };
      const entry = await saved(await update(account.sanna, entryId, accepted));
      assert.deepEqual(
        entry.warnings.map(({ code }) => code),
        ["age_ineligible", "gender_ineligible"],
      );
      // The warning was accepted for this category: other changes need no new acceptance.
      await saved(await update(account.sanna, entryId, { weightClass: "-48" }));
    });

    it("AC-API-001: a dry run returns the entry as it would become and saves nothing", async () => {
      const before = await query("SELECT * FROM entries WHERE id = $1", [entries.sofia]);
      const ifMatch = await versionOf("entries", entries.sofia);
      const path = `/entries/${entries.sofia}?dryRun=true`;
      // Too old for T13, which a dry run only tells.
      const patch = { categoryId: id(40211), weightClass: "-48" };
      const response = await send(account.mikko, "PATCH", path, patch, { ifMatch });
      const entry = await saved(response);
      assert.equal(entry.version, ifMatch);
      assert.equal(entry.categoryId, id(40211));
      assert.deepEqual(
        entry.warnings.map(({ code }) => code),
        ["age_ineligible"],
      );
      assert.deepEqual(await query("SELECT * FROM entries WHERE id = $1", [entries.sofia]), before);
      assert.deepEqual(await audits("entry_changed"), []);
    });

    it("names an unknown category and a weight class that the category doesn't have", async () => {
      const issue = (pointer: string, code: string) => [
        422,
        "validation_failed",
        [{ pointer, code }],
      ];
      const entryId = await registerEetu();
      for (const [patch, expected] of [
        // Another competition's category.
        [{ categoryId: north.M }, issue("/categoryId", "not_in_competition")],
        // The old weight class must fit the new category.
        [{ categoryId: id(40201) }, issue("/weightClass", "not_in_category")],
        [{ weightClass: "-31" }, issue("/weightClass", "not_in_category")],
        [{ contactEmail: "" }, issue("/contactEmail", "required")],
        [{ contactEmail: "koti" }, issue("/contactEmail", "invalid_email")],
        [{ clubId: null }, [422, "unknown_field"]],
        [{}, [422, "validation_failed"]],
      ] as const)
        assert.deepEqual(await refused(await update(account.sanna, entryId, patch)), expected);
    });
  });

  it("BR-REG-012: extra values are replaced as a whole, returned with their types and never logged", async () => {
    await query(
      `INSERT INTO extra_field_definitions
         (id, competition_id, key, label_fi, label_en, type, options, required, position,
          created_at, updated_at)
       VALUES ($1, $4, 'training_camp', 'Training camp', NULL, 'checkbox', NULL, true, 1, $5, $5),
              ($2, $4, 'note', 'Note', NULL, 'text', NULL, false, 2, $5, $5),
              ($3, $4, 'grade_years', 'Years', NULL, 'number', NULL, false, 3, $5, $5)`,
      [id(4890), id(4891), id(4892), TALVIJUDO, TODAY],
    );
    const camp = { key: "training_camp", value: false };
    const all = [camp, { key: "note", value: "vegaani" }, { key: "grade_years", value: 2.5 }];
    const change = (extraValues: unknown, caller = account.mikko) =>
      update(caller, entries.sofia, { extraValues });
    assert.deepEqual((await saved(await change(all))).extraValues, all);
    assert.deepEqual((await saved(await change([camp]))).extraValues, [camp]);
    const missing = {
      pointer: "/extraValues",
      code: "required",
      params: { field: "training_camp" },
    };
    assert.deepEqual(await refused(await change([])), [422, "validation_failed", [missing]]);
    const byStaff = await saved(await change([], account.kaisa));
    assert.deepEqual(byStaff.warnings, [
      { code: "extra_missing", params: { field: "training_camp" } },
    ]);
  });

  it("BR-REG-017: a request that changes nothing saves, audits and tells nothing, also after the deadline", async () => {
    clock.set(new Date("2026-12-06T10:00:00+02:00"));
    const before = await versionOf("entries", entries.sofia);
    const patch = { acceptWarnings: true };
    assert.equal((await saved(await update(account.mikko, entries.sofia, patch))).version, before);
    assert.equal(await versionOf("entries", entries.sofia), before);
    assert.deepEqual(await audits("entry_changed"), []);
    assert.deepEqual(sent, []);
    assert.deepEqual(await refused(await update(account.jari, entries.sofia, patch)), [
      404,
      "not_found",
    ]);
  });

  describe("AC-REG-016 — Withdrawing", () => {
    it("AC-REG-016: Sanna withdraws Eetu on 3.12. and can't register him again", async () => {
      const entryId = await registerEetu();
      await query(
        `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
         VALUES ($1, $2, $3, 'competition_manager', true)`,
        [id(4590), account.leena, TALVIJUDO],
      );
      const now = new Date("2026-12-03T10:00:00+02:00");
      clock.set(now);
      const entry = await saved(await withdraw(account.sanna, entryId));
      assert.equal(entry.status, "withdrawn");
      assert.deepEqual(
        [entry.canChangeCategory, entry.canChangeContact, entry.canWithdraw],
        [false, false, false],
      );
      const [row] = await query(
        `SELECT withdrawn_at, withdrawn_by_account_id, withdraw_reason, updated_at
           FROM entries WHERE id = $1`,
        [entryId],
      );
      assert.deepEqual(row, {
        withdrawn_at: now,
        withdrawn_by_account_id: account.sanna,
        withdraw_reason: "withdrawn",
        updated_at: now,
      });
      assert.equal(await count("competitions", TALVIJUDO), 231);
      assert.deepEqual(messages("entriesChanged")[`account:${account.sanna}`], {
        withdrawnEntryId: [entryId],
      });
      assert.deepEqual(messages("entriesWithdrawnLate"), {
        [`account:${account.leena}`]: { entryId: [entryId] },
      });
      assert.deepEqual(await audits("entry_withdrawn"), [
        {
          entityId: entryId,
          actor: account.sanna,
          onBehalfOf: person.eetu,
          via: "guardian",
          before: { status: "registered" },
          after: { status: "withdrawn" },
        },
      ]);

      const again = await send(
        account.sanna,
        "POST",
        `/competitions/${TALVIJUDO}/entries`,
        {
          entries: [
            { ...eetu, categoryId: category.P11, weightClass: "-30", contactEmail: CONTACT },
          ],
        },
        { key: randomUUID() },
      );
      assert.deepEqual(await refused(again), [409, "registration_not_open"]);
      // Withdrawn is final.
      for (const response of [
        await withdraw(account.sanna, entryId),
        await update(account.kaisa, entryId, { contactPhone: null }),
      ])
        assert.deepEqual(await refused(response), [409, "invalid_status_change"]);
    });

    it("AC-REG-016: before registration closes the managers are not told, and he can enter again", async () => {
      const entryId = await registerEetu();
      await saved(await withdraw(account.sanna, entryId));
      assert.deepEqual(messages("entriesWithdrawnLate"), {});
      assert.notEqual(await registerEetu(), entryId);
    });

    it("BR-REG-019: withdrawing in the closing minute is not late, in the next it is", async () => {
      await query(
        `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
         VALUES ($1, $2, $3, 'competition_manager', true)`,
        [id(4590), account.leena, TALVIJUDO],
      );
      const inTime = await registerEetu();
      clock.set(new Date("2026-12-01T23:59:59.5+02:00"));
      await saved(await withdraw(account.sanna, inTime));
      assert.deepEqual(messages("entriesWithdrawnLate"), {});

      const late = await registerEetu();
      clock.set(new Date("2026-12-02T00:00:00+02:00"));
      await saved(await withdraw(account.sanna, late));
      assert.deepEqual(messages("entriesWithdrawnLate"), {
        [`account:${account.leena}`]: { entryId: [late] },
      });
    });

    it("BR-REG-019: a registered entry can be withdrawn through the deadline's own minute", async () => {
      const [first, second] = [await registerEetu(), entries.sofia];
      clock.set(new Date("2026-12-05T23:59:59.5+02:00"));
      await saved(await withdraw(account.sanna, first));
      clock.set(new Date("2026-12-06T00:00:00+02:00"));
      assert.deepEqual(await refused(await withdraw(account.mikko, second)), [
        409,
        "changes_closed",
      ]);
    });

    it("BR-REG-019: a registered entry until the changes deadline, a waitlisted one until the competition starts", async () => {
      clock.set(new Date("2027-01-29T23:59:59+02:00"));
      assert.deepEqual(await refused(await withdraw(account.noora, entries.noora)), [
        409,
        "changes_closed",
      ]);
      await saved(await withdraw(account.riku, queue.riku));
      clock.set(new Date("2027-01-30T00:00:00+02:00"));
      assert.deepEqual(await refused(await withdraw(account.sanna, queue.iida)), [
        409,
        "changes_closed",
      ]);
    });
  });

  describe("AC-REG-017 — Completed competitions", () => {
    it("AC-REG-017: Aino can't withdraw from Savon Judo 2026, and neither can an Administrator", async () => {
      for (const caller of [account.aino, account.kaisa])
        assert.deepEqual(await refused(await withdraw(caller, entries.ainoSavo)), [
          409,
          "competition_ended",
        ]);
    });

    it("AC-REG-017: only staff may correct the details afterwards", async () => {
      const patch = { contactPhone: "040 000 0001" };
      assert.deepEqual(await refused(await update(account.aino, entries.ainoSavo, patch)), [
        409,
        "competition_ended",
      ]);
      for (const caller of [account.leena, account.kaisa]) {
        const entry = await saved(await update(caller, entries.ainoSavo, patch));
        assert.equal(entry.status, "registered");
        assert.equal(entry.competition.id, SAVO);
      }
    });

    it("BR-REG-020: nobody is promoted or withdrawn in a cancelled competition", async () => {
      await set(POHJOINEN, "status = 'cancelled'");
      for (const [caller, entryId] of [
        [account.noora, entries.noora],
        [account.riku, queue.riku],
      ] as const)
        assert.deepEqual(await refused(await withdraw(caller, entryId)), [
          409,
          "competition_ended",
        ]);
      const patch = { categoryId: id(40408), acceptWarnings: true };
      await saved(await update(account.kaisa, entries.noora, patch));
      assert.deepEqual(await promoted(), []);
    });
  });

  describe("AC-REG-103 — Manual promotion", () => {
    const staff = (accountId: string, role: string, competitionId = POHJOINEN) =>
      query(
        `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
         VALUES ($1, $2, $3, $4, false)`,
        [randomUUID(), accountId, competitionId, role],
      );
    /** Manual mode with this many free places. Heidi is a manager, as Kaisa is an Administrator. */
    const manual = async (free: number) => {
      await set(
        POHJOINEN,
        `waitlist_promotion = 'manual', max_entries = registered_count + ${String(free)}`,
      );
      await staff(account.heidi, "competition_manager");
    };
    const positions = () =>
      query<{ id: string; waitlisted_at: Date }>(
        `SELECT id, waitlisted_at FROM entries
          WHERE competition_id = $1 AND status = 'waitlisted' ORDER BY waitlisted_at, id`,
        [POHJOINEN],
      );

    it("AC-REG-103: the manager promotes Iida, 3rd on the list, and the others keep their order", async () => {
      await manual(1);
      const before = await positions();
      const entry = await saved(await promote(account.heidi, queue.iida));
      assert.equal(entry.status, "registered");
      assert.equal(entry.queuePosition, null);
      assert.deepEqual(await promoted(), [queue.iida]);
      assert.deepEqual(
        await positions(),
        before.filter((row) => row.id !== queue.iida),
      );
      assert.equal(await count("competitions", POHJOINEN), 181);
      assert.deepEqual(messages("entriesPromoted")[`account:${account.sanna}`], {
        entryId: [queue.iida],
      });
      assert.deepEqual(messages("entriesChanged"), {});
      assert.deepEqual(await audits("entry_promoted"), [
        {
          entityId: queue.iida,
          actor: account.heidi,
          onBehalfOf: null,
          via: "staff",
          before: { status: "waitlisted" },
          after: { status: "registered" },
        },
      ]);
    });

    it("BR-REG-104, BR-REG-107: a Competition Responsible promotes while a place is free, never over capacity", async () => {
      await manual(1);
      await staff(account.jari, "competition_responsible");
      await saved(await promote(account.jari, queue.iida));
      assert.deepEqual(messages("entriesPromoted")[`account:${account.sanna}`], {
        entryId: [queue.iida],
      });
      assert.deepEqual(
        (await audits("entry_promoted")).map(({ actor, via }) => [actor, via]),
        [[account.jari, "staff"]],
      );
      assert.deepEqual(await refused(await promote(account.jari, queue.riku)), [
        409,
        "no_free_place",
      ]);
      assert.deepEqual(await promoted(), [queue.iida]);
    });

    it("BR-REG-104: no free place in the competition or in the category is 409 no_free_place", async () => {
      await manual(0);
      assert.deepEqual(await refused(await promote(account.heidi, queue.iida)), [
        409,
        "no_free_place",
      ]);
      // A capacity lowered below the registered count.
      await set(POHJOINEN, "max_entries = 100");
      assert.deepEqual(await refused(await promote(account.kaisa, queue.iida)), [
        409,
        "no_free_place",
      ]);
      await set(POHJOINEN, "max_entries = NULL");
      await limitCategory(north.M, (await count("categories", north.M)) ?? 0);
      assert.deepEqual(await refused(await promote(account.heidi, queue.riku)), [
        409,
        "no_free_place",
      ]);
      assert.deepEqual(await promoted(), []);
      assert.deepEqual(sent, []);
      assert.deepEqual(await audits("entry_promoted"), []);
      // Another category still has room.
      await saved(await promote(account.heidi, queue.anni));
    });

    it("BR-REG-104: in automatic mode only from the minute after the changes deadline on", async () => {
      await staff(account.heidi, "competition_manager");
      const deadline = new Date("2026-12-01T10:00:00+02:00");
      await set(
        POHJOINEN,
        `changes_allowed_until = '${deadline.toISOString()}', max_entries = registered_count + 1`,
      );
      clock.set(new Date(deadline.getTime() + 59_500));
      assert.deepEqual(await refused(await promote(account.heidi, queue.iida)), [
        409,
        "automatic_promotion",
      ]);
      clock.set(new Date(deadline.getTime() + 60_000));
      await saved(await promote(account.heidi, queue.iida));
      assert.deepEqual(await promoted(), [queue.iida]);
    });

    it("BR-REG-104: only a waitlisted entry of a published competition, at its current version", async () => {
      await manual(2);
      const ifMatch = await versionOf("entries", queue.iida);
      const missing = await promote(account.heidi, queue.iida, { ifMatch: null });
      assert.deepEqual(await refused(missing), [400, "if_match_required"]);
      await saved(await promote(account.heidi, queue.iida, { ifMatch }));
      const stale = await promote(account.heidi, queue.iida, { ifMatch });
      assert.equal(stale.headers.get("etag"), await versionOf("entries", queue.iida));
      assert.deepEqual(await refused(stale), [412, "version_mismatch"]);
      for (const entryId of [queue.iida, entries.noora])
        assert.deepEqual(await refused(await promote(account.heidi, entryId)), [
          409,
          "invalid_status_change",
        ]);
      await set(POHJOINEN, "status = 'cancelled'");
      assert.deepEqual(await refused(await promote(account.kaisa, queue.riku)), [
        409,
        "competition_ended",
      ]);
      assert.deepEqual(await promoted(), [queue.iida]);
    });

    it("BR-REG-104: another competition's staff and the registrant are refused", async () => {
      await set(POHJOINEN, "waitlist_promotion = 'manual', max_entries = NULL");
      await staff(account.jari, "competition_responsible", TALVIJUDO);
      await staff(account.leena, "competition_manager", TALVIJUDO);
      const ifMatch = '"1"';
      for (const caller of [account.jari, account.leena, account.sanna, account.iida])
        // The same answer for an entry that doesn't exist (Q93).
        for (const entryId of [queue.iida, id(4799)])
          assert.deepEqual(await refused(await promote(caller, entryId, { ifMatch })), [
            403,
            "forbidden",
          ]);
      assert.deepEqual(await refused(await promote(account.kaisa, id(4799), { ifMatch })), [
        404,
        "not_found",
      ]);
      assert.deepEqual(await promoted(), []);
    });

    for (const [name, limit] of [
      ["competition", () => Promise.resolve([])],
      [
        "category",
        async () => {
          await set(POHJOINEN, "max_entries = NULL");
          return limitCategory(north.M, ((await count("categories", north.M)) ?? 0) + 1);
        },
      ],
    ] as const)
      it(`BR-REG-104: two managers can't both fill the last place of the ${name}`, async () => {
        await manual(1);
        await limit();
        const retries: RetryInfo[] = [];
        const runner = race(POHJOINEN, retries);
        const responses = await Promise.all([
          promote(account.heidi, queue.riku, { runner }),
          promote(account.kaisa, queue.tero, { runner }),
        ]);
        const [won, lost] = responses.toSorted((a, b) => a.status - b.status);
        assert.ok(won && lost);
        const winner = await saved(won);
        assert.deepEqual(await refused(lost), [409, "no_free_place"]);
        assert.deepEqual(await promoted(), [winner.id]);
        assert.equal(await count("competitions", POHJOINEN), 181);
        assert.equal((await audits("entry_promoted")).length, 1);
        assert.deepEqual(
          retries.map(({ name, attempt, forced }) => [name, attempt, forced]),
          [["entry.promote", 1, false]],
        );
      });

    it("BR-REG-104: a promotion and a new entry can't both take the last place", async () => {
      await manual(1);
      const retries: RetryInfo[] = [];
      const runner = race(POHJOINEN, retries);
      const [promotion, added] = await Promise.all([
        promote(account.heidi, queue.iida, { runner }),
        register(
          account.sanna,
          POHJOINEN,
          { ...eetu, categoryId: id(40406), weightClass: "-30" },
          runner,
        ),
      ]);
      const won = promotion.status === 200;
      assert.equal(added.status, won ? "waitlisted" : "registered");
      if (!won) assert.deepEqual(await refused(promotion), [409, "no_free_place"]);
      assert.equal(await count("competitions", POHJOINEN), 181);
      assert.equal(retries.length, 1);
    });
  });

  describe("AC-REG-102 — Staff change entries after the deadlines", () => {
    const staff = (accountId: string, role: string, competitionId = TALVIJUDO) =>
      query(
        `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
         VALUES ($1, $2, $3, $4, false)`,
        [randomUUID(), accountId, competitionId, role],
      );

    it("AC-REG-102: on 8.12. Leena moves Eetu to -34 and Sanna is told", async () => {
      await staff(account.leena, "competition_manager");
      const entryId = await registerEetu();
      clock.set(new Date("2026-12-08T10:00:00+02:00"));
      const entry = await saved(await update(account.leena, entryId, { weightClass: "-34" }));
      assert.deepEqual([entry.category.code, entry.weightClass], ["P11", "-34"]);
      assert.deepEqual(messages("entriesChanged")[`account:${account.sanna}`], {
        changedEntryId: [entryId],
      });
      assert.deepEqual(
        (await audits("entry_changed")).map(({ actor, via }) => [actor, via]),
        [[account.leena, "staff"]],
      );
    });

    it("AC-REG-102: a Competition Responsible moves him back, and withdraws him as staff", async () => {
      await staff(account.leena, "competition_manager");
      await staff(account.heidi, "competition_responsible");
      const entryId = await registerEetu();
      clock.set(new Date("2026-12-08T10:00:00+02:00"));
      await saved(await update(account.leena, entryId, { weightClass: "-34" }));
      // The audit log is read in the order of time.
      clock.set(new Date("2026-12-08T10:01:00+02:00"));
      sent = [];
      const entry = await saved(await update(account.heidi, entryId, { weightClass: "-30" }));
      assert.deepEqual([entry.category.code, entry.weightClass], ["P11", "-30"]);
      assert.deepEqual(
        [entry.canChangeCategory, entry.canChangeContact, entry.canWithdraw],
        [true, true, true],
      );
      assert.deepEqual(messages("entriesChanged")[`account:${account.sanna}`], {
        changedEntryId: [entryId],
      });
      sent = [];
      assert.equal((await saved(await withdraw(account.heidi, entryId))).status, "withdrawn");
      assert.deepEqual(messages("entriesChanged")[`account:${account.sanna}`], {
        withdrawnEntryId: [entryId],
      });
      // Only the registrant side's late withdrawal is told to the managers (NTF-REG-004).
      assert.deepEqual(messages("entriesWithdrawnLate"), {});
      const asStaff = async (action: string) =>
        (await audits(action)).map(({ actor, via, onBehalfOf }) => [actor, via, onBehalfOf]);
      assert.deepEqual(await asStaff("entry_changed"), [
        [account.leena, "staff", person.eetu],
        [account.heidi, "staff", person.eetu],
      ]);
      assert.deepEqual(await asStaff("entry_withdrawn"), [[account.heidi, "staff", person.eetu]]);
    });

    it("AC-REG-102: a Competition Responsible changes nothing in another competition", async () => {
      await staff(account.heidi, "competition_responsible");
      // The same as an entry that doesn't exist.
      const ifMatch = '"1"';
      for (const hidden of [queue.iida, id(4799)])
        for (const response of [
          await update(account.heidi, hidden, { weightClass: "-34" }, { ifMatch }),
          await withdraw(account.heidi, hidden, { ifMatch }),
        ])
          assert.deepEqual(await refused(response), [404, "not_found"]);
      assert.deepEqual(sent, []);
    });

    it("BR-REG-103: a Competition Responsible changes their child's entry as the guardian until the deadline, then as staff", async () => {
      await staff(account.sanna, "competition_responsible");
      const entryId = await registerEetu();
      await saved(await update(account.sanna, entryId, { weightClass: "-34" }));
      clock.set(new Date("2026-12-08T10:00:00+02:00"));
      await saved(await update(account.sanna, entryId, { weightClass: "-30" }));
      assert.deepEqual(
        (await audits("entry_changed")).map(({ via }) => via),
        ["guardian", "staff"],
      );
    });

    it("BR-REG-107: a Competition Responsible can't change an entry into a full category", async () => {
      await staff(account.heidi, "competition_responsible");
      const entryId = await registerEetu();
      await limitCategory(category.P13, (await count("categories", category.P13)) ?? 0);
      const patch = { categoryId: category.P13, weightClass: "-34", acceptWarnings: true };
      assert.deepEqual(await refused(await update(account.heidi, entryId, patch)), [
        409,
        "category_full",
      ]);
    });

    it("BR-REG-103: a manager changes any field and withdraws until the competition is completed", async () => {
      await staff(account.leena, "competition_manager");
      const entryId = await registerEetu();
      // After its last day, but not completed yet.
      clock.set(new Date("2026-12-14T10:00:00+02:00"));
      const patch = {
        categoryId: category.P13,
        weightClass: "-34",
        contactPhone: null,
        acceptWarnings: true,
      };
      const entry = await saved(await update(account.leena, entryId, patch));
      assert.equal(entry.category.code, "P13");
      await set(TALVIJUDO, "status = 'completed'");
      assert.deepEqual(await refused(await withdraw(account.leena, entryId)), [
        409,
        "competition_ended",
      ]);
      await set(TALVIJUDO, "status = 'published'");
      assert.equal((await saved(await withdraw(account.leena, entryId))).status, "withdrawn");
    });

    describe("BR-REG-103: staff changing an entry of their own family", () => {
      const roles = async (action: string) =>
        (await audits(action)).map(({ actor, via, onBehalfOf }) => [actor, via, onBehalfOf]);
      const at = (time: string) => {
        clock.set(new Date(time));
      };
      /** The changes deadline of Tampereen Talvijudo is 5.12. at 23.59. */
      const LAST_MOMENT = "2026-12-05T23:59:59.5+02:00";
      const PASSED = "2026-12-06T00:00:00+02:00";

      it("a manager changes their child's entry as the guardian until the deadline, then as staff", async () => {
        await staff(account.sanna, "competition_manager");
        const entryId = await registerEetu();
        at(LAST_MOMENT);
        await saved(await update(account.sanna, entryId, { weightClass: "-34" }));
        at(PASSED);
        const entry = await saved(await update(account.sanna, entryId, { weightClass: "-30" }));
        assert.deepEqual(
          [entry.canChangeCategory, entry.canChangeContact, entry.canWithdraw],
          [true, true, true],
        );
        assert.deepEqual(await roles("entry_changed"), [
          [account.sanna, "guardian", person.eetu],
          [account.sanna, "staff", person.eetu],
        ]);
      });

      it("contact details have their own deadline, and a combined change is one change as staff", async () => {
        await staff(account.sanna, "competition_manager");
        const entryId = await registerEetu();
        const phone = { contactPhone: "040 000 0001" };
        at(PASSED);
        await saved(await update(account.sanna, entryId, phone));
        // Audit entries of one instant have no order.
        at("2026-12-06T00:00:01+02:00");
        await saved(await update(account.sanna, entryId, { ...phone, weightClass: "-34" }));
        at("2026-12-13T00:00:00+02:00");
        await saved(await update(account.sanna, entryId, phone));
        assert.deepEqual(await roles("entry_changed"), [
          [account.sanna, "guardian", person.eetu],
          [account.sanna, "staff", person.eetu],
          [account.sanna, "staff", person.eetu],
        ]);
      });

      for (const [name, time, via, isTold] of [
        ["before registration closes: as the guardian", TODAY.toISOString(), "guardian", false],
        ["after it closes: as the guardian, managers are told", LAST_MOMENT, "guardian", true],
        ["after the changes deadline: as staff, managers are not told", PASSED, "staff", false],
      ] as const)
        it(`a manager withdraws their child's entry ${name}`, async () => {
          await staff(account.sanna, "competition_manager");
          const entryId = await registerEetu();
          at(time);
          await saved(await withdraw(account.sanna, entryId));
          assert.deepEqual(await roles("entry_withdrawn"), [[account.sanna, via, person.eetu]]);
          assert.deepEqual(
            messages("entriesWithdrawnLate"),
            isTold ? { [`account:${account.sanna}`]: { entryId: [entryId] } } : {},
          );
          assert.deepEqual(messages("entriesChanged")[`account:${account.sanna}`], {
            withdrawnEntryId: [entryId],
          });
        });

      it("a manager who competes acts as themselves until the deadline, then as staff", async () => {
        await staff(account.noora, "competition_manager", POHJOINEN);
        const noora = id(4031);
        const change = { weightClass: "-57" };
        // Registration closes on 15.1. and there is no separate changes deadline.
        at("2027-01-15T23:59:59.5+02:00");
        await saved(await update(account.noora, entries.noora, change));
        at("2027-01-16T00:00:00+02:00");
        await saved(await update(account.noora, entries.noora, change));
        await saved(await withdraw(account.noora, entries.noora));
        assert.deepEqual(await roles("entry_changed"), [
          [account.noora, "self", null],
          [account.noora, "staff", noora],
        ]);
        assert.deepEqual(await roles("entry_withdrawn"), [[account.noora, "staff", noora]]);
        assert.deepEqual(messages("entriesWithdrawnLate"), {});
      });

      it("a manager who competes withdraws as themselves before the deadline", async () => {
        await staff(account.noora, "competition_manager", POHJOINEN);
        await saved(await withdraw(account.noora, entries.noora));
        assert.deepEqual(await roles("entry_withdrawn"), [[account.noora, "self", null]]);
      });

      it("a waitlisted entry is withdrawn as the registrant until the competition starts", async () => {
        await staff(account.sanna, "competition_manager", POHJOINEN);
        await staff(account.riku, "competition_manager", POHJOINEN);
        at("2027-01-29T23:59:59+02:00");
        await saved(await withdraw(account.sanna, queue.iida));
        at("2027-01-30T00:00:00+02:00");
        await saved(await withdraw(account.riku, queue.riku));
        assert.deepEqual(
          (await roles("entry_withdrawn")).map(([actor, via]) => [actor, via]),
          [
            [account.sanna, "guardian"],
            [account.riku, "staff"],
          ],
        );
      });

      it("an Administrator who is the guardian is treated like the manager", async () => {
        await insertDelegation(db.pool(), id(4690), id(4008), person.eetu);
        const entryId = await registerEetu();
        at(LAST_MOMENT);
        await saved(await update(account.kaisa, entryId, { weightClass: "-34" }));
        at(PASSED);
        await saved(await withdraw(account.kaisa, entryId));
        assert.deepEqual(await roles("entry_changed"), [[account.kaisa, "guardian", person.eetu]]);
        assert.deepEqual(await roles("entry_withdrawn"), [[account.kaisa, "staff", person.eetu]]);
      });

      it("BR-REG-012: required extra fields bind them only while they act as the guardian", async () => {
        await query(
          `INSERT INTO extra_field_definitions
             (id, competition_id, key, label_fi, label_en, type, options, required, position,
              created_at, updated_at)
           VALUES ($1, $2, 'training_camp', 'Training camp', NULL, 'checkbox', NULL, true, 1, $3, $3)`,
          [id(4890), TALVIJUDO, TODAY],
        );
        await staff(account.sanna, "competition_manager");
        const { id: entryId } = await register(account.sanna, TALVIJUDO, {
          ...eetu,
          categoryId: category.P11,
          weightClass: "-30",
          extraValues: [{ key: "training_camp", value: true }],
        });
        at(LAST_MOMENT);
        const [status] = await refused(await update(account.sanna, entryId, { extraValues: [] }));
        assert.equal(status, 422);
        at(PASSED);
        await saved(await update(account.sanna, entryId, { extraValues: [] }));
        assert.deepEqual(await roles("entry_changed"), [[account.sanna, "staff", person.eetu]]);
      });

      it("a guardian who is not staff is refused after the deadline", async () => {
        const entryId = await registerEetu();
        at(LAST_MOMENT);
        await saved(await update(account.sanna, entryId, { weightClass: "-34" }));
        at(PASSED);
        for (const response of [
          await update(account.sanna, entryId, { weightClass: "-30" }),
          await withdraw(account.sanna, entryId),
        ])
          assert.deepEqual(await refused(response), [409, "changes_closed"]);
        assert.deepEqual(await roles("entry_changed"), [[account.sanna, "guardian", person.eetu]]);
        assert.deepEqual(await audits("entry_withdrawn"), []);
      });

      it("a manager who is not family acts as staff before and after the deadline", async () => {
        await staff(account.leena, "competition_manager");
        const entryId = await registerEetu();
        const asStaff = [account.leena, "staff", person.eetu];
        at(LAST_MOMENT);
        await saved(await update(account.leena, entryId, { weightClass: "-34" }));
        const other = await saved(await withdraw(account.leena, entries.sofia));
        assert.equal(other.status, "withdrawn");
        at(PASSED);
        await saved(await update(account.leena, entryId, { weightClass: "-30" }));
        await saved(await withdraw(account.leena, entryId));
        assert.deepEqual(await roles("entry_changed"), [asStaff, asStaff]);
        assert.deepEqual(await roles("entry_withdrawn"), [
          [account.leena, "staff", person.sofia],
          asStaff,
        ]);
        assert.deepEqual(messages("entriesWithdrawnLate"), {});
      });

      it("BR-AUTH-008: a manager whose guardian rights have ended acts only as staff", async () => {
        await insertDelegation(db.pool(), id(4690), id(4011), person.aatu);
        await staff(account.ville, "competition_manager", POHJOINEN);
        const { id: entryId } = await register(account.ville, POHJOINEN, {
          personId: person.aatu,
          clubId: club.tampere,
          categoryId: id(40402),
          weightClass: "-73",
        });
        // Aatu's 18th birthday is 12.12., well before the deadline.
        at("2026-12-11T23:59:59+02:00");
        await saved(await update(account.ville, entryId, { contactPhone: null }));
        at("2026-12-12T00:00:00+02:00");
        await saved(await update(account.ville, entryId, { contactPhone: null }));
        assert.deepEqual(await roles("entry_changed"), [
          [account.ville, "guardian", person.aatu],
          [account.ville, "staff", person.aatu],
        ]);
      });
    });
  });

  it("BR-REG-107: a Competition Responsible registers while there is room, then onto the waiting list", async () => {
    await query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
       VALUES ($1, $2, $3, 'competition_responsible', false)`,
      [randomUUID(), account.heidi, TALVIJUDO],
    );
    const entry = { ...eetu, weightClass: "-30" };
    const first = await register(account.heidi, TALVIJUDO, { ...entry, categoryId: category.P11 });
    assert.equal(first.status, "registered");
    const [row] = await query("SELECT registered_via AS via FROM entries WHERE id = $1", [
      first.id,
    ]);
    assert.deepEqual(row, { via: "staff" });
    await limitCategory(category.P13, (await count("categories", category.P13)) ?? 0);
    const second = await register(account.heidi, TALVIJUDO, {
      ...entry,
      weightClass: "-34",
      categoryId: category.P13,
      acceptWarnings: true,
    });
    assert.equal(second.status, "waitlisted");
  });

  describe("who may change an entry", () => {
    it("BR-REG-001: everyone else gets 404, as for an entry that doesn't exist", async () => {
      const ifMatch = '"1"';
      for (const [caller, entryId] of [
        [account.jari, queue.iida],
        [account.leena, queue.iida],
        [account.sanna, id(4799)],
        [account.kaisa, id(4799)],
        [account.kaisa, "not-an-id"],
      ] as const)
        for (const response of [
          await send(caller, "PATCH", `/entries/${entryId}`, { contactPhone: null }, { ifMatch }),
          await send(caller, "POST", `/entries/${entryId}/withdraw`, undefined, { ifMatch }),
        ])
          assert.deepEqual(await refused(response), [404, "not_found"]);
    });

    it("BR-AUTH-021: Mikko loses the entry he made when Sofia blocks the club", async () => {
      const mikko = await saved(await update(account.mikko, entries.sofia, { contactPhone: null }));
      assert.equal(mikko.registeredBy.via, "club_representative");
      await query("INSERT INTO person_club_blocks VALUES ($1, $2, $3, $4, now(), now())", [
        id(5091),
        person.sofia,
        club.tampere,
        account.kaisa,
      ]);
      for (const response of [
        await update(account.mikko, entries.sofia, { contactPhone: null }),
        await withdraw(account.mikko, entries.sofia),
      ])
        assert.deepEqual(await refused(response), [404, "not_found"]);
    });

    it("BR-AUTH-021: Sanna loses Eetu's entry when the guardian link is revoked", async () => {
      const entryId = await registerEetu();
      await setDelegationStatus(db.pool(), person.eetu, "revoked");
      assert.deepEqual(await refused(await withdraw(account.sanna, entryId)), [404, "not_found"]);
    });

    it("BR-AUTH-008: Ville loses Aatu's entry at midnight on his 18th birthday, Finnish time", async () => {
      await insertDelegation(db.pool(), id(4690), id(4011), person.aatu);
      const { id: entryId } = await register(account.ville, POHJOINEN, {
        personId: person.aatu,
        clubId: club.tampere,
        categoryId: id(40402),
        weightClass: "-73",
      });
      clock.set(new Date("2026-12-11T23:59:59+02:00"));
      await saved(await update(account.ville, entryId, { contactPhone: null }));
      clock.set(new Date("2026-12-12T00:00:00+02:00"));
      for (const response of [
        await update(account.ville, entryId, { contactPhone: null }),
        await withdraw(account.ville, entryId),
      ])
        assert.deepEqual(await refused(response), [404, "not_found"]);
    });

    it("authorization.md §8: a guardian who didn't register sees the contact, a club's other entry doesn't show it", async () => {
      const entryId = await registerEetu();
      const staff = await saved(await update(account.kaisa, entryId, { weightClass: "-34" }));
      assert.ok(staff.contact);
      // Iida's own entry, made by Sanna.
      const own = await saved(await update(account.iida, queue.iida, { contactPhone: null }));
      assert.ok(own.contact);
      // An entry of Mikko's member that somebody else made.
      await query("UPDATE entries SET registered_by_account_id = $2 WHERE id = $1", [
        entries.sofia,
        account.kaisa,
      ]);
      const member = await saved(
        await update(account.mikko, entries.sofia, { weightClass: "-52" }),
      );
      assert.ok(!("contact" in member));
    });
  });

  it("an entry ID in upper case is the same entry, also in the audit log", async () => {
    const upper = queue.iida.toUpperCase();
    const read = await saved(await send(account.sanna, "GET", `/entries/${upper}`, undefined));
    assert.equal(read.id, queue.iida);
    await saved(await update(account.sanna, upper, { contactPhone: null }));
    // Manual mode with one free place, for the promotion.
    await set(POHJOINEN, "waitlist_promotion = 'manual', max_entries = registered_count + 1");
    assert.equal((await saved(await promote(account.kaisa, upper))).status, "registered");
    assert.equal((await saved(await withdraw(account.sanna, upper))).status, "withdrawn");
    for (const action of ["entry_changed", "entry_promoted", "entry_withdrawn"])
      assert.deepEqual(
        (await audits(action)).map(({ entityId }) => entityId),
        [queue.iida],
        action,
      );
  });

  describe("BR-API-004 — If-Match", () => {
    it("is required, and an old version is 412 with the current one", async () => {
      const current = await versionOf("entries", entries.sofia);
      for (const [method, path, body] of [
        ["PATCH", `/entries/${entries.sofia}`, { contactPhone: null }],
        ["POST", `/entries/${entries.sofia}/withdraw`, undefined],
      ] as const) {
        assert.deepEqual(await refused(await send(account.mikko, method, path, body)), [
          400,
          "if_match_required",
        ]);
        const stale = await send(account.mikko, method, path, body, { ifMatch: '"1"' });
        assert.equal(stale.headers.get("etag"), current);
        assert.deepEqual(await refused(stale), [412, "version_mismatch"]);
      }
    });

    it("lets one of two simultaneous withdrawals through", async () => {
      const runner = race(POHJOINEN, []);
      const responses = await Promise.all([
        withdraw(account.noora, entries.noora, { runner }),
        withdraw(account.kaisa, entries.noora, { runner }),
      ]);
      assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 412]);
      assert.deepEqual(await promoted(), [queue.riku]);
    });

    it("AC-DEV-005: a forced conflict is retried, and one place moves", async () => {
      const runner = createTransactionRunner(db.pool(), { forcedConflicts: ["entry.withdraw"] });
      await saved(await withdraw(account.noora, entries.noora, { runner }));
      assert.deepEqual(await promoted(), [queue.riku]);
      assert.equal((await audits("entry_withdrawn")).length, 1);
    });
  });
});
