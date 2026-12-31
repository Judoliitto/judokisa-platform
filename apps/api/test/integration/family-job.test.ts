// The nightly `family` job (features/delegations.md BR-ID-035, BR-ID-041 to BR-ID-043, §10).
// Messages go through the real outbox and sender to a list.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import type { AccountPrincipal } from "@judokisa/authz";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type ConnectionSource,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { decideDelegation, type Decision } from "../../src/delegations/decide-delegation.ts";
import { loadPendingInvitations } from "../../src/delegations/claim-invitation.ts";
import { family } from "../../src/jobs/family.ts";
import { runJobs } from "../../src/jobs/runner.ts";
import type { Email } from "../../src/notifications/email.ts";
import { outboxDelivery } from "../../src/notifications/outbox.ts";
import { createSender } from "../../src/notifications/sender.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { insertDelegation } from "../delegation-rows.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
/** The nightly run on Kasper's 18th birthday. */
const BIRTHDAY = new Date("2027-03-09T05:00:00+02:00");
const DAY = 24 * 60 * 60 * 1000;
const clock = testClock(BIRTHDAY);
const siteUrl = "http://localhost:5478";
const notifications = createNotifications({ clock, delivery: outboxDelivery({ clock, siteUrl }) });

const id = (tail: number) => `0193a5c0-0000-7000-8000-${String(tail).padStart(12, "0")}`;
/** Marjut is Kasper's only guardian, and Sanna is Iida's. Kasper has no account, Iida has one. */
const people = {
  sanna: 4000,
  iida: 4002,
  mikko: 4003,
  aino: 4004,
  kaisa: 4008,
  ville: 4011,
  tiina: 4013,
  kasper: 4023,
  marjut: 4038,
} as const;
type Name = keyof typeof people;
const person = (name: Name) => id(people[name]);
const account = (name: Name) => id(name === "marjut" ? 4117 : people[name] + 100);
const kasperLink = id(4606);
/** Reuse the ID of Tiina's seeded request for the scenarios that add it back. */
const ainoRequest = id(4602);
const [second, third, invitation] = [id(4991), id(4992), id(4993)];
const kasperEmail = "kasper.ojala@example.com";
const marjutEmail = "marjut.sorsa@example.com";

const TABLES = [
  "persons",
  "accounts",
  "federation_roles",
  "delegations",
  "claim_invitations",
  "action_tokens",
  "outbound_messages",
  "audit_entries",
];

const query = async (sql: string, values: unknown[] = []) =>
  (await db.pool().query<Record<string, unknown>>(sql, values)).rows;
const born = (name: Name, date: string | null) =>
  query("UPDATE persons SET date_of_birth = $2 WHERE id = $1", [person(name), date]);
const recordEmail = (name: Name, email: string) =>
  query("UPDATE persons SET email = $2 WHERE id = $1", [person(name), email]);
const guardian = (name: Name, child: Name, delegationId = second) =>
  insertDelegation(db.pool(), delegationId, person(name), person(child));

async function link(delegationId: string) {
  const [row] = await query(
    `SELECT status, end_reason AS reason, ended_by_account_id AS by, ended_at AS at,
            requested_first_name || ' ' || requested_last_name AS typed
       FROM delegations WHERE id = $1`,
    [delegationId],
  );
  assert.ok(row);
  return row;
}
const state = async (delegationId: string) => {
  const { status, reason } = await link(delegationId);
  return [status, reason];
};
const audits = () =>
  query(
    `SELECT action, via, actor_account_id AS actor, on_behalf_of_person_id AS person,
            entity_id AS id, before::json AS before, after::json AS after
       FROM audit_entries ORDER BY occurred_at, entity_id`,
  );
const actions = async () => (await audits()).map(({ action }) => action);
const invitations = () =>
  query(
    `SELECT v.kind, v.status, v.email, v.invited_by_account_id AS by, t.token_hash AS hash
       FROM claim_invitations v JOIN action_tokens t ON t.id = v.token_id
      WHERE v.person_id = $1 ORDER BY v.id`,
    [person("kasper")],
  );
/** "event address" of each stored message. */
const stored = async () =>
  (
    await query(
      "SELECT notification_id AS n, recipient_email AS e, site_url FROM outbound_messages",
    )
  )
    .map((row) => {
      assert.equal(row["site_url"], siteUrl);
      return `${String(row["n"])} ${String(row["e"])}`;
    })
    .sort();

async function invite(
  kind: "guardian_invite" | "admin_invite",
  by: Name,
  expiresAt = new Date(clock.now().getTime() + DAY),
) {
  await query(
    `INSERT INTO action_tokens (id, purpose, subject_id, expires_at, created_at, updated_at)
     VALUES ($1, 'claim_invitation', $1, $2, $3, $3)`,
    [invitation, expiresAt, clock.now()],
  );
  await query(
    `INSERT INTO claim_invitations (id, person_id, kind, email, invited_by_account_id, token_id,
       status, created_at, updated_at)
     VALUES ($1, $2, $3, 'koti@example.com', $4, $1, 'pending', $5, $5)`,
    [invitation, person("kasper"), kind, account(by), clock.now()],
  );
}

/** Calls `once` one time, before the first statement that matches, on another connection. */
function runnerWith(matches: RegExp, once: () => Promise<unknown>) {
  let done = false;
  const source: ConnectionSource = {
    connect: async () => {
      const connection = await db.pool().connect();
      return {
        query: async (text, values) => {
          if (!done && matches.test(text)) {
            done = true;
            await once();
          }
          return connection.query(text, values);
        },
        release: (destroy) => {
          connection.release(destroy);
        },
      };
    },
  };
  return { transactions: createTransactionRunner(source), reached: () => done };
}

async function run(transactions = createTransactionRunner(db.pool())) {
  const lines: string[] = [];
  const [result] = await runJobs([family], {
    services: { clock, db: db.pool(), transactions, notifications },
    log: createLogger({ sink: (line) => lines.push(line) }),
  });
  assert.ok(result);
  // Hard rule 2.
  assert.doesNotMatch(lines.join("\n"), /@|Ojala|Kasper|Sorsa|Koskinen|Lehtinen|\d{4}-\d\d-\d\d"/);
  return result;
}
/** The run with a change by somebody else after it has read what is due and before its lock. */
async function runRacing(change: () => Promise<unknown>) {
  const { transactions, reached } = runnerWith(/FOR UPDATE/, change);
  const result = await run(transactions);
  assert.ok(reached());
  return result;
}

async function send() {
  const emails: Email[] = [];
  await createSender({
    clock,
    transactions: createTransactionRunner(db.pool()),
    siteUrl,
    log: createLogger({ sink: () => undefined }),
    email: {
      send: (email) => {
        emails.push(email);
        return Promise.resolve(null);
      },
    },
  }).sendDue();
  return emails;
}

/** A decision through the same function as the API, at `at`. */
function decide(
  name: Name,
  delegationId: string,
  decision: Decision,
  { at, transactions }: { at: Date; transactions?: ReturnType<typeof createTransactionRunner> },
) {
  const principal: AccountPrincipal = {
    kind: "account",
    accountId: account(name),
    personId: person(name),
    age: null,
    referee: false,
    federationRoles: [],
    competitionRoles: [],
    clubRoles: [],
    guardianFor: [],
  };
  return query("SELECT updated_at AS v FROM delegations WHERE id = $1", [delegationId]).then(
    ([row]) =>
      decideDelegation(
        {
          transactions: transactions ?? createTransactionRunner(db.pool()),
          clock: testClock(at),
          notifications,
        },
        {
          principal,
          delegationId,
          ifMatch: `"${String((row?.["v"] as Date).getTime())}"`,
          decision,
        },
      ),
  );
}

describe("family job", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    // The nightly run would expire the seeded requests before the conditions under test.
    await query("DELETE FROM delegations WHERE status = 'requested'");
    await snapshotTables(db.pool(), TABLES);
  });
  beforeEach(async () => {
    clock.set(BIRTHDAY);
    await restoreTables(db.pool(), TABLES);
  });

  describe("guardian links at 18", () => {
    it("AC-ID-025: the link expires, and Kasper and the guardian are told", async () => {
      await recordEmail("kasper", kasperEmail);
      const result = await run();
      assert.deepEqual([result.ok, result.changed], [true, 1]);
      assert.deepEqual(await link(kasperLink), {
        status: "expired",
        reason: "turned_18",
        by: null,
        at: BIRTHDAY,
        typed: null,
      });
      const [ended, invited] = await audits();
      assert.deepEqual(ended, {
        action: "delegation_expired",
        via: "job:family",
        actor: null,
        person: null,
        id: kasperLink,
        before: { status: "active" },
        after: { status: "expired", endReason: "turned_18" },
      });
      assert.deepEqual(
        [invited?.["action"], invited?.["via"], invited?.["actor"], invited?.["person"]],
        ["claim_invitation_created", "job:family", null, null],
      );
      assert.doesNotMatch(JSON.stringify(invited), /@/);
      assert.deepEqual(await stored(), [
        `guardiansEndedAt18 ${marjutEmail}`,
        `invitedToClaim ${kasperEmail}`,
      ]);
      // The job makes no token. The link is made when the message is sent.
      assert.deepEqual(await invitations(), [
        { kind: "turned_18", status: "pending", email: kasperEmail, by: null, hash: null },
      ]);
      const emails = await send();
      const toKasper = emails.find(({ to }) => to === kasperEmail);
      assert.match(toKasper?.text ?? "", /^http:\/\/localhost:5478\/kutsu#[\w-]{43}$/m);
      assert.equal(emails.length, 2);
    });

    it("AC-ID-025: nothing ends on the last day before the birthday", async () => {
      clock.set(new Date("2027-03-08T23:59:59+02:00"));
      assert.equal((await run()).changed, 0);
      clock.set(new Date("2027-03-09T00:00:00+02:00"));
      assert.equal((await run()).changed, 1);
    });

    it("NTF-ID-015: one notice each for a person with an account and all the former guardians", async () => {
      await born("iida", "2009-03-09");
      await born("kasper", "2010-03-09");
      await guardian("ville", "iida");
      // She has an account, so no invitation goes to the address that was recorded before it.
      await recordEmail("iida", "koti@example.com");
      await run();
      assert.deepEqual(await stored(), [
        "guardiansEndedAt18 iida.lehtinen@example.com",
        "guardiansEndedAt18 sanna.lehtinen@example.com",
        "guardiansEndedAt18 ville.mattila@example.com",
      ]);
      assert.deepEqual(await actions(), ["delegation_expired", "delegation_expired"]);
      assert.deepEqual(await query("SELECT 1 FROM claim_invitations"), []);
    });

    it("two persons with the same guardian get a notice each", async () => {
      await born("iida", "2009-03-09");
      assert.equal((await run()).ok, true);
      assert.deepEqual(await stored(), [
        "guardiansEndedAt18 iida.lehtinen@example.com",
        `guardiansEndedAt18 ${marjutEmail}`,
        "guardiansEndedAt18 sanna.lehtinen@example.com",
      ]);
    });

    it("running twice tells once, and a missed night is caught up", async () => {
      await recordEmail("kasper", kasperEmail);
      clock.set(new Date(BIRTHDAY.getTime() + 5 * DAY));
      await run();
      const [messages, entries] = [await stored(), await audits()];
      assert.equal(messages.length, 2);
      assert.equal((await run()).changed, 0);
      clock.advance(DAY);
      assert.equal((await run()).changed, 0);
      assert.deepEqual([await stored(), await audits()], [messages, entries]);
    });

    it("two runs at once tell once", async () => {
      await recordEmail("kasper", kasperEmail);
      const first = await runRacing(run);
      assert.deepEqual([first.ok, first.changed, first.skipped], [true, 0, 1]);
      assert.equal((await stored()).length, 2);
      assert.equal((await invitations()).length, 1);
      const together = await Promise.all([run(), run()]);
      assert.ok(together.every(({ ok, changed }) => ok && changed === 0));
    });

    it("Q42: born on 29 February, the link ends on 28 February in a common year", async () => {
      await born("kasper", "2008-02-29");
      // 2026 is a common year.
      clock.set(new Date("2026-02-27T23:59:59+02:00"));
      assert.equal((await run()).changed, 0);
      clock.set(new Date("2026-02-28T00:00:00+02:00"));
      assert.equal((await run()).changed, 1);
      assert.deepEqual(await state(kasperLink), ["expired", "turned_18"]);
    });

    it("a missing date of birth leaves the link and the request alone", async () => {
      await born("kasper", null);
      await insertDelegation(db.pool(), second, person("ville"), person("kasper"), {
        status: "requested",
      });
      await query("UPDATE delegations SET requested_at = $2 WHERE id = $1", [second, clock.now()]);
      assert.equal((await run()).changed, 0);
      assert.deepEqual(await state(kasperLink), ["active", null]);
      assert.deepEqual(await state(second), ["requested", null]);
    });

    it("AC-ID-026: coach and trusted helper links stay", async () => {
      await insertDelegation(db.pool(), second, person("mikko"), person("kasper"), {
        type: "coach",
      });
      await insertDelegation(db.pool(), third, person("ville"), person("kasper"), {
        type: "trusted_helper",
      });
      assert.equal((await run()).changed, 1);
      assert.deepEqual(await state(second), ["active", null]);
      assert.deepEqual(await state(third), ["active", null]);
    });

    it("a date of birth corrected meanwhile keeps the link", async () => {
      await recordEmail("kasper", kasperEmail);
      const result = await runRacing(() => born("kasper", "2009-03-10"));
      assert.deepEqual([result.ok, result.changed, result.skipped], [true, 0, 1]);
      assert.deepEqual(await state(kasperLink), ["active", null]);
      assert.deepEqual([await stored(), await audits(), await invitations()], [[], [], []]);
    });

    it("a link revoked meanwhile stays revoked, and its guardian gets no second notice", async () => {
      await guardian("ville", "kasper");
      await runRacing(() =>
        query(
          `UPDATE delegations SET status = 'revoked', end_reason = 'revoked', ended_at = $2
            WHERE id = $1`,
          [second, clock.now()],
        ),
      );
      assert.deepEqual(await state(second), ["revoked", "revoked"]);
      assert.deepEqual(await state(kasperLink), ["expired", "turned_18"]);
      assert.deepEqual(await stored(), [`guardiansEndedAt18 ${marjutEmail}`]);
    });

    it("the end is not saved without its audit entry", async () => {
      await query(
        "ALTER TABLE audit_entries ADD CONSTRAINT test_refuse CHECK (action = 'none') NOT VALID",
      );
      try {
        assert.equal((await run()).ok, false);
      } finally {
        await query("ALTER TABLE audit_entries DROP CONSTRAINT test_refuse");
      }
      assert.deepEqual(await state(kasperLink), ["active", null]);
      assert.deepEqual(await stored(), []);
    });
  });

  describe("the invitation at 18 (BR-ID-043)", () => {
    const noticeToMarjut = async () =>
      (await send()).find(({ to }) => to === marjutEmail)?.text ?? "";

    it("AC-ID-027: never at a former guardian's address, and the notice says to sign up", async () => {
      await recordEmail("kasper", "Marjut.Sorsa@Example.com");
      await run();
      assert.deepEqual(await invitations(), []);
      assert.deepEqual(await stored(), [`guardiansEndedAt18 ${marjutEmail}`]);
      const text = await noticeToMarjut();
      assert.match(text, /hän voi tehdä ne itse Judokisassa/);

      // It reads the same when the person was invited.
      await restoreTables(db.pool(), TABLES);
      await recordEmail("kasper", kasperEmail);
      clock.set(BIRTHDAY);
      await run();
      assert.equal((await invitations()).length, 1);
      assert.equal(await noticeToMarjut(), text);
    });

    it("AC-ID-027: nor at the address of a guardian whose link ended years ago", async () => {
      await guardian("ville", "kasper");
      await query(
        `UPDATE delegations SET status = 'revoked', end_reason = 'stepped_down', ended_at = $2
          WHERE id = $1`,
        [second, new Date("2026-12-01T10:00:00Z")],
      );
      await recordEmail("kasper", "ville.mattila@example.com");
      await run();
      assert.deepEqual(await invitations(), []);
    });

    it("BR-ID-018: nor at the address of anybody else's account", async () => {
      await recordEmail("kasper", "tiina.koskinen@example.com");
      await run();
      assert.deepEqual(await invitations(), []);
    });

    it("no recorded address: no invitation", async () => {
      await run();
      assert.deepEqual(await invitations(), []);
      assert.deepEqual(await stored(), [`guardiansEndedAt18 ${marjutEmail}`]);
    });

    it("an address corrected meanwhile to a guardian's is not used", async () => {
      await recordEmail("kasper", kasperEmail);
      await runRacing(() => recordEmail("kasper", marjutEmail));
      assert.deepEqual(await state(kasperLink), ["expired", "turned_18"]);
      assert.deepEqual(await invitations(), []);
    });

    it("a guardian's own invitation ends with the links, also when no new one is made", async () => {
      await born("kasper", "2009-03-10");
      await invite("guardian_invite", "marjut");
      const pending = () => loadPendingInvitations(db.pool(), [person("kasper")], clock.now());
      assert.equal((await pending()).size, 1);
      await born("kasper", "2009-03-09");
      await run();
      assert.deepEqual(
        (await invitations()).map((row) => [row["kind"], row["status"], row["email"]]),
        [["guardian_invite", "revoked", null]],
      );
      assert.deepEqual(await actions(), ["delegation_expired", "claim_invitation_revoked"]);
    });

    it("BR-ID-019: the new invitation replaces an earlier one", async () => {
      await recordEmail("kasper", kasperEmail);
      await invite("admin_invite", "kaisa");
      await run();
      const rows = await invitations();
      assert.deepEqual(
        new Set(rows.map((row) => `${String(row["kind"])} ${String(row["status"])}`)),
        new Set(["admin_invite revoked", "turned_18 pending"]),
      );
    });

    it("an Administrator's invitation stays when no new one is made", async () => {
      await invite("admin_invite", "kaisa");
      await run();
      assert.deepEqual(
        (await invitations()).map((row) => [row["kind"], row["status"]]),
        [["admin_invite", "pending"]],
      );
    });
  });

  describe("guardian requests", () => {
    const addRequest = async (requestedAt: string, child: Name = "aino") => {
      await insertDelegation(db.pool(), ainoRequest, person("tiina"), person(child), {
        status: "requested",
      });
      await query(
        `UPDATE delegations SET requested_at = $2, requested_first_name = 'Aino',
                requested_last_name = 'Koskinen' WHERE id = $1`,
        [ainoRequest, requestedAt],
      );
    };

    it("AC-ID-021: a request nobody decided expires, and the requester is told", async () => {
      await addRequest("2026-10-20T10:00:00+03:00");
      clock.set(new Date("2026-11-20T05:00:00+02:00"));
      assert.equal((await run()).changed, 1);
      assert.deepEqual(await link(ainoRequest), {
        status: "rejected",
        reason: "request_expired",
        by: null,
        at: clock.now(),
        typed: "Aino Koskinen",
      });
      assert.deepEqual(
        (await audits()).map(({ action, via, actor, after }) => [action, via, actor, after]),
        [
          [
            "delegation_request_expired",
            "job:family",
            null,
            { status: "rejected", endReason: "request_expired" },
          ],
        ],
      );
      assert.deepEqual(await stored(), ["guardianRequestDecided tiina.koskinen@example.com"]);
      assert.equal((await run()).changed, 0);
      assert.equal((await stored()).length, 1);
    });

    it("BR-ID-035: not a moment before 30 days", async () => {
      await addRequest("2026-10-20T10:00:00Z");
      clock.set(new Date("2026-11-19T09:59:59.999Z"));
      assert.equal((await run()).changed, 0);
      clock.set(new Date("2026-11-19T10:00:00Z"));
      assert.equal((await run()).changed, 1);
    });

    it("a child who turned 18: the reason is turned_18, and only a link gets the 18 notice", async () => {
      await addRequest("2027-03-01T10:00:00Z", "kasper");
      await run();
      assert.deepEqual(await state(ainoRequest), ["rejected", "turned_18"]);
      assert.deepEqual(await stored(), [
        "guardianRequestDecided tiina.koskinen@example.com",
        `guardiansEndedAt18 ${marjutEmail}`,
      ]);
    });

    const requestedAt = "2026-10-20T10:00:00Z";
    const expiry = new Date("2026-11-19T10:00:00Z");
    const justBefore = new Date(expiry.getTime() - 1);

    it("an approval saved first stands, and the job tells nobody that it expired", async () => {
      await addRequest(requestedAt);
      clock.set(expiry);
      const result = await runRacing(async () => {
        const approved = await decide("aino", ainoRequest, "approve", { at: justBefore });
        assert.equal(approved.outcome, "saved");
      });
      assert.deepEqual([result.ok, result.changed, result.skipped], [true, 0, 1]);
      assert.deepEqual(await state(ainoRequest), ["active", null]);
      assert.ok(!(await actions()).includes("delegation_request_expired"));
    });

    it("an approval that comes second changes nothing", async () => {
      await addRequest(requestedAt);
      clock.set(expiry);
      const { transactions, reached } = runnerWith(/UPDATE delegations/, run);
      const late = await decide("aino", ainoRequest, "approve", { at: justBefore, transactions });
      assert.ok(reached());
      // The job's change is a new version, so the caller must read the request again.
      assert.equal(late.outcome, "version_mismatch");
      assert.deepEqual(await state(ainoRequest), ["rejected", "request_expired"]);
      assert.deepEqual(await stored(), ["guardianRequestDecided tiina.koskinen@example.com"]);
    });

    it("a date of birth corrected meanwhile keeps a request open", async () => {
      await addRequest("2027-03-01T10:00:00Z");
      await born("aino", "2009-03-09");
      await query("DELETE FROM delegations WHERE id = $1", [kasperLink]);
      const result = await runRacing(() => born("aino", "2009-03-10"));
      assert.deepEqual([result.ok, result.skipped], [true, 1]);
      assert.deepEqual(await state(ainoRequest), ["requested", null]);
    });

    it("Q137: the typed names are cleared 30 days after the end, and counted only", async () => {
      await addRequest(requestedAt);
      clock.set(expiry);
      await run();
      clock.set(new Date(expiry.getTime() + 30 * DAY - 1));
      assert.equal((await run()).changed, 0);
      assert.equal((await link(ainoRequest))["typed"], "Aino Koskinen");
      clock.advance(1);
      assert.equal((await run()).changed, 1);
      assert.equal((await link(ainoRequest))["typed"], null);
      const last = (await audits()).at(-1);
      assert.deepEqual(
        [last?.["action"], last?.["via"], last?.["after"]],
        ["family.clear_typed_names", "job:family", { requestsCleared: 1 }],
      );
      assert.equal((await run()).changed, 0);
      assert.equal((await stored()).length, 1);
    });
  });

  describe("overdue own-login invitations", () => {
    beforeEach(() => born("kasper", "2012-03-09"));

    it("BR-ID-019: an overdue invitation ends and its address is erased", async () => {
      await invite("guardian_invite", "marjut", new Date(clock.now().getTime() + 1));
      assert.equal((await run()).changed, 0);
      clock.advance(1);
      assert.equal((await run()).changed, 1);
      assert.deepEqual(
        (await invitations()).map((row) => [row["status"], row["email"]]),
        [["expired", null]],
      );
      assert.deepEqual(
        (await audits()).map(({ action, via, actor, person }) => [action, via, actor, person]),
        [["claim_invitation_expired", "job:family", null, null]],
      );
      assert.equal((await run()).changed, 0);
      assert.deepEqual(await stored(), []);
    });

    it("an invitation whose message is sent meanwhile starts its 14 days again", async () => {
      await invite("guardian_invite", "marjut", clock.now());
      const result = await runRacing(() =>
        query("UPDATE action_tokens SET expires_at = $2 WHERE id = $1", [
          invitation,
          new Date(clock.now().getTime() + 14 * DAY),
        ]),
      );
      assert.deepEqual([result.ok, result.changed, result.skipped], [true, 0, 1]);
      assert.equal((await invitations())[0]?.["status"], "pending");
    });
  });

  describe("the family lists", () => {
    beforeEach(async () => {
      await born("kasper", "2012-03-09");
      await invite("guardian_invite", "marjut");
    });
    const listed = async () =>
      (await loadPendingInvitations(db.pool(), [person("kasper")], clock.now())).size;

    it("Q138: an invitation that its link would refuse is not shown as pending", async () => {
      assert.equal(await listed(), 1);
      await query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [account("marjut")]);
      assert.equal(await listed(), 0, "the inviter's account is not active");
      await query("UPDATE accounts SET status = 'active' WHERE id = $1", [account("marjut")]);
      await query(
        "INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')",
        [third, account("marjut")],
      );
      await query("DELETE FROM delegations WHERE id = $1", [kasperLink]);
      assert.equal(await listed(), 0, "a guardian's invitation, and the inviter is no guardian");
    });
  });
});
