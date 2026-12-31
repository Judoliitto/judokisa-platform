// Who is told of guardian requests, guardian links and claim invitations, when the event is raised
// and when the message is sent later (features/notifications.md BR-NTF-013 to BR-NTF-017). The
// tests write the rows directly. claim-invitations.test.ts tests invitations from the API on.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type Tx,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { createClaimInvitation } from "../../src/accounts/claim-invitations.ts";
import type { Email } from "../../src/notifications/email.ts";
import type { NotificationEvent } from "../../src/notifications/events.ts";
import { recipientId } from "../../src/notifications/message.ts";
import { outboxDelivery } from "../../src/notifications/outbox.ts";
import { createSender } from "../../src/notifications/sender.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { insertDelegation } from "../delegation-rows.ts";
import { noticesAfter } from "../notices.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const START = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(START);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const siteUrl = "http://localhost:5441";

const id = (tail: string) => `0193a5c0-0000-7000-8000-00000000${tail}`;
/** Sample people (sample-data.md §1). Everybody but Eetu has an account. */
const people = {
  sanna: "4000",
  eetu: "4001",
  iida: "4002",
  mikko: "4003",
  aino: "4004",
  petri: "4007",
  kaisa: "4008",
  tiina: "4013",
  veeti: "4018",
  lauri: "4024",
  joel: "4032",
} as const;
type Name = keyof typeof people;
const person = (name: Name) => id(people[name]);
const account = (name: Name) => id(people[name].replace(/^40/, "41"));
const nameOf = new Map((Object.keys(people) as Name[]).map((name) => [account(name), name]));

/** Sanna is the guardian of Eetu (born 14.3.2017) and Iida (2.8.2012). Tiina asked for Aino. */
const [eetuLink, iidaLink, ainoRequest, veetiRequest] = [
  id("4600"),
  id("4601"),
  id("4602"),
  id("4607"),
];
const [second, invitation, token] = [id("4991"), id("4992"), id("4993")];
const iidaEve = new Date("2030-08-01T23:59:00+03:00");
const iida18 = new Date("2030-08-02T00:00:00+03:00");
const eetu18 = new Date("2035-03-14T00:00:00+02:00");

const lines: string[] = [];
const log = createLogger({ sink: (line) => lines.push(line) });

const APPROVED = "status = 'active', verification_method = 'athlete_approval', approved_at = now()";
const ended = (status: string, reason: string) =>
  `status = '${status}', end_reason = '${reason}', ended_at = now()`;
const TURNED_18 = ended("expired", "turned_18");
const REVOKED = ended("revoked", "revoked");
const cleared = ", requested_first_name = NULL, requested_last_name = NULL";
/** A change of one delegation. The names go when the request is approved or cancelled. */
const setLink = (link: string, set: string) => (tx: Tx) =>
  tx.query(
    `UPDATE delegations SET ${set}${set.includes("'rejected'") ? "" : cleared} WHERE id = $1`,
    [link],
  );
const born = (name: Name, date: string | null) => (tx: Tx) =>
  tx.query("UPDATE persons SET date_of_birth = $2 WHERE id = $1", [person(name), date]);
const disabled = (name: Name) => (tx: Tx) =>
  tx.query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [account(name)]);
const reenabled = (name: Name) => (tx: Tx) =>
  tx.query("UPDATE accounts SET status = 'active' WHERE id = $1", [account(name)]);
const administrator = (name: Name) => (tx: Tx) =>
  tx.query("INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')", [
    id("4996"),
    account(name),
  ]);
const guardian = (name: Name, child: Name) => (tx: Tx) =>
  insertDelegation(tx, second, person(name), person(child));
type Change = (tx: Tx) => Promise<unknown>;
const nothing: Change = () => Promise.resolve();

/** Who is told of the event after the changes, as "name kind of record". All is rolled back. */
async function told(event: NotificationEvent, ...changes: Change[]) {
  const messages = await noticesAfter(db.pool(), clock, event, async (tx) => {
    for (const change of changes) await change(tx);
  });
  assert.doesNotMatch(JSON.stringify(messages), /@|Lehtinen|Koskinen/i);
  return messages
    .map(({ recipient, records }) => {
      const who = nameOf.get(recipientId(recipient)) ?? recipient.kind;
      return `${who} ${Object.keys(records).join()}`;
    })
    .sort();
}

/** Raises the event now and sends the messages later, after more changes. Returns the emails. */
async function sentLater(event: NotificationEvent, at: Date, change: Change = nothing) {
  const transactions = createTransactionRunner(db.pool());
  const delivery = outboxDelivery({ clock, siteUrl });
  await transactions.write("test.notify", (tx) =>
    createNotifications({ clock, delivery }).notify(tx, event),
  );
  await transactions.write("test.change", change);
  clock.set(at);
  return sendCaptured();
}

async function sendCaptured() {
  const transactions = createTransactionRunner(db.pool());
  const emails: Email[] = [];
  const email = {
    send: (sent: Email) => {
      emails.push(sent);
      return Promise.resolve(null);
    },
  };
  await createSender({ clock, transactions, email, siteUrl, log }).sendDue();
  return emails.sort((a, b) => a.to.localeCompare(b.to));
}
const to = (emails: readonly Email[]) => emails.map((email) => email.to.split("@")[0]);
const run = (...changes: Change[]) =>
  createTransactionRunner(db.pool()).write("test.change", async (tx) => {
    for (const change of changes) await change(tx);
  });

describe("family notifications", () => {
  before(async () => {
    await migrate(
      createTransactionRunner(db.pool()),
      testClock(START),
      join(root, "packages/db/migrations"),
    );
  });
  beforeEach(async () => {
    clock.set(START);
    lines.length = 0;
    for (const table of ["outbound_messages", "claim_invitations", "action_tokens", "delegations"])
      await db.pool().query(`DELETE FROM ${table}`);
    await seed(
      createTransactionRunner(db.pool()),
      join(root, "packages/db/seed"),
      await readSeedSources(root),
    );
  });

  describe("NTF-ID-009: a guardian request was made", () => {
    const event = { id: "guardianRequested", delegationId: ainoRequest } as const;
    const administrators = ["joel childDelegationId", "kaisa childDelegationId"];

    it("AC-NTF-012: the family is told when it can decide, except the requester", async () => {
      assert.deepEqual(await told(event), ["aino ownDelegationId"]);
      assert.deepEqual(await told(event, guardian("sanna", "aino")), [
        "aino ownDelegationId",
        "sanna childDelegationId",
      ]);
      assert.deepEqual(await told(event, administrator("tiina")), ["aino ownDelegationId"]);
      // An Administrator who is an effective guardian is still told as a guardian.
      assert.deepEqual(await told(event, guardian("kaisa", "aino")), [
        "aino ownDelegationId",
        "kaisa childDelegationId",
      ]);
    });

    it("AC-NTF-012: waiting requests are told to uninvolved Administrators only", async () => {
      const waiting = { id: "guardianRequested", delegationId: veetiRequest } as const;
      assert.deepEqual(await told(waiting), administrators);
      for (const status of ["requested", "revoked"] as const) {
        const involved: Change = (tx) =>
          insertDelegation(tx, second, person("kaisa"), person("veeti"), { status });
        assert.deepEqual(await told(waiting, involved), ["joel childDelegationId"], status);
      }
      assert.deepEqual(await told(waiting, disabled("joel")), ["kaisa childDelegationId"]);
      const emails = await sentLater(waiting, START);
      assert.deepEqual(to(emails), ["joel.karppinen", "kaisa.nieminen"]);
      for (const { text } of emails)
        assert.match(text, /^Heidi Laine pyytää.*\nLapsi: Veeti Laine\n/);
    });

    it("AC-NTF-012: an Administrator is no longer told if the family can decide before sending", async () => {
      const waiting = { id: "guardianRequested", delegationId: veetiRequest } as const;
      assert.deepEqual(await sentLater(waiting, START, guardian("sanna", "veeti")), []);
    });

    it("AC-NTF-012: a child is told from the 13th birthday, never with an unknown date", async () => {
      assert.deepEqual(await told(event, born("aino", "2013-11-22")), ["aino ownDelegationId"]);
      for (const date of ["2013-11-23", null])
        assert.deepEqual(await told(event, born("aino", date)), administrators);
    });

    it("AC-NTF-012: coaches, former guardians and disabled accounts are not told", async () => {
      assert.deepEqual(await told(event, disabled("aino")), administrators);
      for (const other of [
        { type: "coach" },
        { status: "requested" },
        { status: "revoked" },
      ] as const)
        assert.deepEqual(
          await told(event, disabled("aino"), (tx) =>
            insertDelegation(tx, second, person("sanna"), person("aino"), other),
          ),
          administrators,
        );
      assert.deepEqual(await told(event, disabled("kaisa")), ["aino ownDelegationId"]);
    });

    it("AC-NTF-012: nobody is told once the request is not open or the child is 18", async () => {
      for (const set of [APPROVED, ended("rejected", "rejected"), ended("revoked", "stepped_down")])
        assert.deepEqual(await told(event, setLink(ainoRequest, set)), [], set);
      assert.deepEqual(await told(event, born("aino", "2008-11-22")), []);
      assert.deepEqual(await told(event, born("aino", "2008-11-23")), ["aino ownDelegationId"]);
      assert.deepEqual(await sentLater(event, new Date("2026-12-18T09:00:00Z")), []);
    });

    it("AC-NTF-012: a family that can no longer decide gets no retroactive Administrator message", async () => {
      try {
        assert.deepEqual(await sentLater(event, START, disabled("aino")), []);
      } finally {
        await run(reenabled("aino"));
      }
    });

    it("AC-NTF-012: decided before it is sent, nobody gets it", async () => {
      assert.deepEqual(
        await sentLater(event, new Date(+START + HOUR), setLink(ainoRequest, APPROVED)),
        [],
      );
    });

    it("the text names the requester", async () => {
      const [aino, ...others] = await sentLater(event, START);
      assert.equal(others.length, 0);
      assert.match(aino?.text ?? "", /^Tiina Koskinen pyytää päästä huoltajaksesi/);
      assert.doesNotMatch(aino?.text ?? "", /Aino/);
    });
  });

  describe("NTF-ID-010: a request was decided or expired", () => {
    const event = { id: "guardianRequestDecided", delegationId: ainoRequest } as const;
    const requester = ["tiina delegateDelegationId"];
    const outcomes = {
      approved: APPROVED,
      rejected: ended("rejected", "rejected"),
      expired: ended("rejected", "request_expired"),
      turned18: ended("rejected", "turned_18"),
    };

    it("AC-NTF-013: only the requester is told, and only of an outcome", async () => {
      for (const [outcome, set] of Object.entries(outcomes))
        assert.deepEqual(await told(event, setLink(ainoRequest, set)), requester, outcome);
      assert.deepEqual(await told(event), [], "waiting");
      assert.deepEqual(
        await told(event, setLink(ainoRequest, ended("revoked", "stepped_down"))),
        [],
        "cancelled",
      );
      assert.deepEqual(
        await told(event, setLink(ainoRequest, outcomes.rejected), disabled("tiina")),
        [],
      );
    });

    it("AC-NTF-013: an approval is told only while the link gives rights", async () => {
      await run(setLink(ainoRequest, APPROVED), born("aino", "2008-11-23"));
      assert.deepEqual(await told(event), requester);
      assert.deepEqual(await told(event, setLink(ainoRequest, REVOKED)), []);
      // 18 at midnight.
      assert.deepEqual(await sentLater(event, new Date("2026-11-23T00:00:00+02:00")), []);
    });

    it("AC-NTF-013: the text tells nothing of the child's record", async () => {
      // The record's name differs from the typed one.
      await run((tx) =>
        tx.query("UPDATE persons SET first_name = 'Venla', last_name = 'Salo' WHERE id = $1", [
          person("aino"),
        ]),
      );
      const texts: Record<string, string> = {};
      for (const [outcome, set] of Object.entries(outcomes)) {
        await run((tx) =>
          tx.query(
            `UPDATE delegations SET status = 'requested', approved_at = NULL, ended_at = NULL,
               end_reason = NULL,
               requested_first_name = 'Aino', requested_last_name = 'Koskinen' WHERE id = $1`,
            [ainoRequest],
          ),
        );
        await run(setLink(ainoRequest, set));
        const [email] = await sentLater(event, clock.now());
        assert.equal(email?.to, "tiina.koskinen@example.com");
        texts[outcome] = `${email.subject}\n${email.text}`;
        assert.doesNotMatch(texts[outcome], /Venla|Salo|18|Seinäjoen/, outcome);
      }
      assert.match(texts["rejected"] ?? "", /nimen annoit: Aino Koskinen/);
      // The child's birthday can't be told from the text.
      assert.equal(texts["turned18"], texts["expired"]);
      assert.notEqual(texts["rejected"], texts["expired"]);
    });
  });

  describe("NTF-ID-013: a guardian link was created or ended", () => {
    const created = { id: "guardianLinkChanged", created: second } as const;
    const ending = { id: "guardianLinkChanged", ended: second } as const;
    const link = (child: Name) => guardian("mikko", child);
    const everybody = [
      "iida ownDelegationId",
      "mikko delegateDelegationId",
      "sanna childDelegationId",
    ];

    it("AC-NTF-014: the child, the guardian and the other guardians are told", async () => {
      assert.deepEqual(await told(created, link("iida")), everybody);
      assert.deepEqual(await told(created, link("eetu")), everybody.slice(1));
      for (const reason of ["revoked", "stepped_down"])
        assert.deepEqual(
          await told(ending, link("iida"), setLink(second, ended("revoked", reason))),
          everybody,
          reason,
        );
      // An unknown date of birth counts as a minor.
      assert.deepEqual(await told(created, link("iida"), born("iida", null)), everybody);
      assert.deepEqual(await told(created, link("iida"), disabled("iida")), everybody.slice(1));
    });

    it("AC-NTF-014: a request is not a link, and an ended link is not a new one", async () => {
      const request = (event: NotificationEvent, set?: string) =>
        told(event, set ? setLink(ainoRequest, set) : nothing);
      assert.deepEqual(await request({ id: "guardianLinkChanged", created: ainoRequest }), []);
      for (const set of [ended("rejected", "rejected"), ended("revoked", "stepped_down")])
        assert.deepEqual(
          await request({ id: "guardianLinkChanged", ended: ainoRequest }, set),
          [],
          set,
        );
      assert.deepEqual(await told(created, link("iida"), setLink(second, REVOKED)), []);
      assert.deepEqual(await told(ending, link("iida")), []);
      // A guardian again before the message left: "no longer a guardian" would be wrong.
      assert.deepEqual(
        await told(ending, link("iida"), setLink(second, REVOKED), (tx) =>
          insertDelegation(tx, id("4994"), person("mikko"), person("iida")),
        ),
        [],
      );
    });

    it("AC-NTF-014: a coach link has no notice yet", async () => {
      const coach: Change = (tx) =>
        insertDelegation(tx, second, person("mikko"), person("iida"), { type: "coach" });
      assert.deepEqual(await told(created, coach), []);
      assert.deepEqual(await told(ending, coach, setLink(second, REVOKED)), []);
    });

    it("AC-NTF-014: from the 18th birthday only the person themselves hears of an ended link", async () => {
      const changes = [link("iida"), setLink(second, REVOKED)];
      clock.set(iidaEve);
      assert.deepEqual(await told(ending, ...changes), everybody);
      clock.set(iida18);
      assert.deepEqual(await told(ending, ...changes), ["iida ownDelegationId"]);
      assert.deepEqual(await told(created, link("iida")), []);
      // The end at 18 has a notice of its own.
      assert.deepEqual(await told(ending, link("iida"), setLink(second, TURNED_18)), []);
    });

    it("AC-NTF-014: a removed guardian is told later too, but not after the birthday", async () => {
      await run(link("iida"), setLink(second, REVOKED));
      clock.set(new Date(+iidaEve - HOUR));
      const emails = await sentLater(ending, iidaEve);
      assert.deepEqual(to(emails), ["iida.lehtinen", "mikko.rantanen", "sanna.lehtinen"]);
      assert.match(emails[0]?.text ?? "", /^Mikko Rantanen ei ole enää huoltajasi/);
      // The removed guardian gets the first name only.
      assert.match(emails[1]?.text ?? "", /\nLapsi: Iida\n/);
      assert.match(emails[2]?.text ?? "", /^Mikko Rantanen ei ole enää.*\nLapsi: Iida Lehtinen\n/);
      assert.deepEqual(to(await sentLater(ending, iida18)), ["iida.lehtinen"]);
    });
  });

  describe("NTF-ID-015: the 18th birthday", () => {
    const event = (...delegationIds: string[]) =>
      ({ id: "guardiansEndedAt18", delegationIds }) as const;

    it("AC-NTF-015: the person and each former guardian are told, also when it is sent later", async () => {
      clock.set(iida18);
      await run(
        guardian("mikko", "iida"),
        setLink(iidaLink, TURNED_18),
        setLink(second, TURNED_18),
      );
      assert.deepEqual(await told(event(iidaLink, second)), [
        "iida ownDelegationId",
        "mikko delegateDelegationId",
        "sanna delegateDelegationId",
      ]);
      const emails = await sentLater(event(iidaLink, second), new Date(+iida18 + 5 * DAY));
      assert.deepEqual(to(emails), ["iida.lehtinen", "mikko.rantanen", "sanna.lehtinen"]);
      assert.match(emails[0]?.text ?? "", /^Olet täyttänyt 18 vuotta/);
      assert.match(emails[2]?.text ?? "", /^Iida on täyttänyt 18 vuotta/);
      // The same as for a person without one (AC-ID-027).
      assert.match(emails[2]?.text ?? "", /hän voi tehdä ne itse Judokisassa\.$/);
    });

    it("AC-ID-027, AC-NTF-015: the former guardian of a person without an account reads that they can sign up", async () => {
      clock.set(eetu18);
      await run(setLink(eetuLink, TURNED_18));
      const emails = await sentLater(event(eetuLink), eetu18);
      assert.deepEqual(to(emails), ["sanna.lehtinen"]);
      assert.match(emails[0]?.text ?? "", /hän voi tehdä ne itse Judokisassa\.$/);
    });

    it("AC-NTF-015: only links that ended at 18 count, and only while the person is an adult", async () => {
      clock.set(iida18);
      assert.deepEqual(await told(event(iidaLink)), [], "still active");
      assert.deepEqual(await told(event(iidaLink), setLink(iidaLink, REVOKED)), [], "revoked");
      const turned = setLink(iidaLink, TURNED_18);
      // A guardian removed earlier, and a request that ended on the same day.
      assert.deepEqual(
        await told(
          event(iidaLink, second),
          turned,
          guardian("mikko", "iida"),
          setLink(second, REVOKED),
        ),
        ["iida ownDelegationId", "sanna delegateDelegationId"],
      );
      assert.deepEqual(
        await told(
          event(ainoRequest),
          born("aino", "2010-01-01"),
          setLink(ainoRequest, ended("rejected", "turned_18")),
        ),
        [],
      );
      assert.deepEqual(await told(event(iidaLink), turned, disabled("sanna")), [
        "iida ownDelegationId",
      ]);
      // The date of birth was corrected before the message left.
      assert.deepEqual(await told(event(iidaLink), turned, born("iida", "2012-08-03")), []);
    });

    it("an event with links of two people fails", async () => {
      clock.set(eetu18);
      await assert.rejects(
        run(setLink(iidaLink, TURNED_18), setLink(eetuLink, TURNED_18), (tx) =>
          createNotifications({ clock, delivery: outboxDelivery({ clock, siteUrl }) }).notify(
            tx,
            event(iidaLink, eetuLink),
          ),
        ),
        /several persons/,
      );
    });
  });

  describe("claim invitations", () => {
    const made = { id: "invitedToClaim", invitationId: invitation } as const;
    const accepted = { id: "invitationAccepted", invitationId: invitation } as const;
    const invited = ["invitation invitationId"];
    const invite =
      ({
        kind = "guardian_invite",
        by = "sanna",
        email = "eetu.lehtinen",
      }: { kind?: string; by?: Name | null; email?: string } = {}) =>
      async (tx: Tx) => {
        const now = clock.now();
        await tx.query(
          `INSERT INTO action_tokens (id, purpose, subject_id, expires_at, created_at, updated_at)
           VALUES ($1, 'claim_invitation', $2, $3, $4, $4)`,
          [token, invitation, new Date(now.getTime() + 14 * DAY), now],
        );
        await tx.query(
          `INSERT INTO claim_invitations (id, person_id, kind, email, invited_by_account_id,
             token_id, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $7)`,
          [invitation, person("eetu"), kind, `${email}@example.com`, by && account(by), token, now],
        );
      };
    const end = (status: string) => (tx: Tx) =>
      tx.query("UPDATE claim_invitations SET status = $2, email = NULL WHERE id = $1", [
        invitation,
        status,
      ]);
    /** Eetu's new account, made with the invitation. */
    const accept = async (tx: Tx) => {
      await tx.query(
        "INSERT INTO accounts (id, person_id, local_subject, status) VALUES ($1, $2, $1, 'active')",
        [id("4995"), person("eetu")],
      );
      await tx.query(
        `UPDATE claim_invitations SET status = 'accepted', email = NULL, accepted_account_id = $2
          WHERE id = $1`,
        [invitation, id("4995")],
      );
    };
    const admin = invite({ kind: "admin_invite", by: "kaisa" });
    const at18 = invite({ kind: "turned_18", by: null });
    const steppedDown = setLink(eetuLink, ended("revoked", "stepped_down"));

    const guardianNotice = { id: "guardianToldOfInvitation", invitationId: invitation } as const;

    const createInvitation = (by: "kaisa" | "sanna", child: "eetu" | "lauri", key: string) =>
      createClaimInvitation(
        {
          transactions: createTransactionRunner(db.pool()),
          clock,
          notifications: createNotifications({
            clock,
            delivery: outboxDelivery({ clock, siteUrl }),
          }),
        },
        {
          principal: {
            kind: "account",
            accountId: account(by),
            personId: person(by),
            age: null,
            referee: false,
            federationRoles: [],
            competitionRoles: [],
            clubRoles: [],
          },
          personId: person(child),
          email: `${child === "eetu" ? "eetu.lehtinen" : "lauri.peltonen"}@example.com`,
          idempotencyKey: key,
          verification: by === "kaisa" ? { check: "other", checkNote: "Tarkistettu" } : {},
        },
      );

    it("AC-NTF-017: a replacement Administrator invitation tells the guardian once", async () => {
      const replacement = randomUUID();
      for (const key of [randomUUID(), replacement, replacement])
        assert.equal((await createInvitation("kaisa", "eetu", key)).outcome, "created");

      const emails = await sendCaptured();
      assert.deepEqual(to(emails), ["eetu.lehtinen", "sanna.lehtinen"]);
      const notice = emails.find(({ to }) => to === "sanna.lehtinen@example.com");
      assert.ok(notice);
      assert.match(notice.text, /Lapsi: Eetu Lehtinen/);
      assert.match(notice.text, /Voit perua kutsun Judokisassa/);
      assert.doesNotMatch(notice.subject, /Eetu|Lehtinen/);
      assert.doesNotMatch(notice.text, /@|Tarkistettu|\/kutsu#/);
    });

    it("AC-NTF-017: a guardian invitation and an adult invitation do not tell guardians", async () => {
      await run(administrator("sanna"));
      try {
        assert.equal((await createInvitation("sanna", "eetu", randomUUID())).outcome, "created");
        assert.equal((await createInvitation("kaisa", "lauri", randomUUID())).outcome, "created");
        assert.deepEqual(to(await sendCaptured()), ["eetu.lehtinen", "lauri.peltonen"]);
      } finally {
        await run((tx) => tx.query("DELETE FROM federation_roles WHERE id = $1", [id("4996")]));
      }
    });

    it("AC-NTF-017: the guardian must have an active account while the invitation works", async () => {
      assert.deepEqual(await told(guardianNotice, admin), ["sanna invitationId"]);
      assert.deepEqual(await told(guardianNotice, admin, disabled("sanna")), []);
      assert.deepEqual(await told(guardianNotice, invite()), []);
      assert.deepEqual(await told(guardianNotice, admin, accept), []);
      assert.deepEqual(await told(guardianNotice, admin, born("eetu", "2008-11-22")), []);
    });

    for (const [why, change] of [
      ["the invitation is revoked", end("revoked")],
      ["the guardian steps down", steppedDown],
      ["the guardian account is disabled", disabled("sanna")],
    ] as const) {
      it(`AC-NTF-017: no message is sent after ${why}`, async () => {
        await run(admin);
        try {
          assert.deepEqual(await sentLater(guardianNotice, new Date(+START + HOUR), change), []);
        } finally {
          await run(reenabled("sanna"));
        }
      });
    }

    it("AC-NTF-011: the invited address is told while the invitation is pending", async () => {
      assert.deepEqual(await told(made, invite()), invited);
      assert.deepEqual(await told(made, admin), invited);
      for (const status of ["revoked", "expired"])
        assert.deepEqual(await told(made, invite(), end(status)), [], status);
      assert.deepEqual(await told(made, invite(), accept), []);
    });

    it("AC-NTF-011: an invitation dies with the inviter's right to invite (Q138)", async () => {
      assert.deepEqual(await told(made, invite(), steppedDown), []);
      assert.deepEqual(await told(made, invite(), disabled("sanna")), []);
      assert.deepEqual(await told(made, invite(), born("eetu", "2008-11-22")), []);
      assert.deepEqual(await told(made, invite({ by: "mikko" })), []);
      // An Administrator may invite at any age, but not after losing the role.
      assert.deepEqual(await told(made, admin, born("eetu", "2008-11-22")), invited);
      const noRole: Change = (tx) =>
        tx.query("DELETE FROM federation_roles WHERE account_id = $1", [account("kaisa")]);
      assert.deepEqual(await told(made, admin, noRole), []);
    });

    it("AC-NTF-011: the invitation at 18 never goes to a former guardian's address", async () => {
      assert.deepEqual(await told(made, at18), [], "a minor");
      clock.set(eetu18);
      const turned = setLink(eetuLink, TURNED_18);
      assert.deepEqual(await told(made, turned, at18), invited);
      const toSanna = invite({ kind: "turned_18", by: null, email: "Sanna.Lehtinen" });
      assert.deepEqual(await told(made, turned, toSanna), []);
    });

    it("the message has the link, and the two first names only", async () => {
      await run(invite());
      const [email] = await sentLater(made, new Date(+START + HOUR));
      assert.equal(email?.to, "eetu.lehtinen@example.com");
      assert.match(email.text, /^Hei Eetu!\n\nSanna kutsui sinut/);
      assert.match(email.text, /\nhttp:\/\/localhost:5441\/kutsu#[\w-]{43}\n/);
      assert.doesNotMatch(email.text, /Lehtinen/);
      assert.doesNotMatch(lines.join("\n"), /kutsu|@|Eetu/);
    });

    it("AC-NTF-011: a revoked, overdue or orphaned invitation sends nothing later", async () => {
      const cases: [string, Date, Change][] = [
        ["revoked", new Date(+START + HOUR), end("revoked")],
        ["the guardian stepped down", new Date(+START + HOUR), steppedDown],
        ["never sent in 14 days", new Date(+START + 14 * DAY), nothing],
      ];
      for (const [why, at, change] of cases) {
        clock.set(START);
        await db.pool().query("DELETE FROM claim_invitations");
        await db.pool().query("DELETE FROM action_tokens");
        await run(setLink(eetuLink, `${APPROVED}, ended_at = NULL, end_reason = NULL`), invite());
        assert.deepEqual(await sentLater(made, at, change), [], why);
        const { rows } = await db
          .pool()
          .query<{ status: string }>("SELECT status FROM outbound_messages ORDER BY id DESC");
        assert.equal(rows[0]?.status, "dropped", why);
      }
      // Just in time.
      clock.set(START);
      await run((tx) => tx.query("DELETE FROM claim_invitations"));
      await run((tx) => tx.query("DELETE FROM action_tokens"));
      await run(setLink(eetuLink, `${APPROVED}, ended_at = NULL, end_reason = NULL`), invite());
      const last = new Date(+START + 14 * DAY - 1000);
      assert.equal((await sentLater(made, last)).length, 1);
    });

    it("AC-NTF-011: whoever invited hears of the acceptance, while they still could invite", async () => {
      const guardianTold = ["sanna invitationId"];
      assert.deepEqual(await told(accepted, invite(), accept), guardianTold);
      assert.deepEqual(await told(accepted, admin, accept), ["kaisa invitationId"]);
      assert.deepEqual(await told(accepted, at18, accept), []);
      assert.deepEqual(await told(accepted, invite()), [], "not accepted");
      assert.deepEqual(await told(accepted, invite(), accept, steppedDown), []);
      assert.deepEqual(await told(accepted, invite(), accept, disabled("sanna")), []);
      assert.deepEqual(await told(accepted, invite(), accept, born("eetu", "2008-11-22")), []);
    });

    it("AC-NTF-011: a guardian whose rights end before sending doesn't hear of the acceptance", async () => {
      await run(invite(), accept);
      clock.set(new Date(+eetu18 - HOUR));
      assert.deepEqual(await sentLater(accepted, eetu18), []);
      clock.set(START);
      const [email] = await sentLater(accepted, START);
      assert.equal(email?.to, "sanna.lehtinen@example.com");
      assert.match(email.text, /^Eetu Lehtinen on tehnyt omat tunnukset/);
    });
  });
});
