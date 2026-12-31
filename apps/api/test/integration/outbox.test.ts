// The email outbox on a real database: storing, claiming with two senders, checking recipients
// again, retries and secret links. The emails go to a recording adapter, or to a stand-in for
// Mailpit's API: the shared Mailpit is never touched.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type RetryInfo,
  type TransactionRunner,
} from "@judokisa/db";
import { removeGeneratedEntries, throwAwayDatabase } from "@judokisa/db/testing";
import { code, createLogger } from "@judokisa/log";
import { createApp } from "../../src/app.ts";
import { localIdentity } from "../../src/local-identity.ts";
import { mailpitAdapter } from "../../src/notifications/adapters/mailpit.ts";
import { catalog, type Catalog } from "../../src/notifications/catalog.ts";
import { EmailError, type Email, type EmailAdapter } from "../../src/notifications/email.ts";
import type { NotificationEvent } from "../../src/notifications/events.ts";
import { outboxDelivery } from "../../src/notifications/outbox.ts";
import { createSender, type SenderDeps } from "../../src/notifications/sender.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { routes } from "../../src/routes/index.ts";
import { setDelegationStatus } from "../delegation-rows.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const START = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(START);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const siteUrl = "http://localhost:5442";

const id = (tail: string) => `0193a5c0-0000-7000-8000-00000000${tail}`;
const competition = id("0203");
// Sample people (sample-data.md §1, §4).
const [sanna, iidaAccount, mikkoAccount, leena] = [id("4100"), id("4102"), id("4103"), id("4106")];
const [eetu, iida, mikko] = [id("4001"), id("4002"), id("4003")];
const [eetuEntry, iidaEntry, mikkoEntry] = [id("4901"), id("4902"), id("4904")];
const SANNA = "sanna.lehtinen@example.com";
const IIDA = "iida.lehtinen@example.com";
const CLUB = "seura@example.com";
/** Iida was born 2.8.2012. */
const eveOf18 = new Date("2030-08-01T20:58:00Z");
const midnight = new Date("2030-08-01T21:00:00Z");

/** A whole JSON string that is a UUID or a log line's time. */
const GENERATED = /"(?:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|\d{4}-\d\d-\d\dT[\d:.]+Z)"/g;
const lines: string[] = [];
const log = createLogger({ sink: (line) => lines.push(line) });

/** Keeps the emails it is given. */
function recorder() {
  const emails: Email[] = [];
  const email: EmailAdapter = {
    send: (sent) => {
      emails.push(sent);
      return Promise.resolve(`mail-${String(emails.length)}`);
    },
  };
  return { email, emails, to: () => emails.map((sent) => sent.to).sort() };
}
const failing: EmailAdapter = {
  send: () => Promise.reject(new EmailError(code("mailpit_unreachable"))),
};

const sender = (email: EmailAdapter, more: Partial<SenderDeps> = {}) =>
  createSender({
    clock,
    transactions: createTransactionRunner(db.pool()),
    email,
    siteUrl,
    log,
    ...more,
  });

const store = (event: NotificationEvent, site = siteUrl) =>
  createTransactionRunner(db.pool()).write("test.notify", (tx) =>
    createNotifications({ clock, delivery: outboxDelivery({ clock, siteUrl: site }) }).notify(
      tx,
      event,
    ),
  );

async function addEntry(
  entryId: string,
  personId: string,
  contact: string,
  { by = sanna, via = "guardian" } = {},
) {
  await db.pool().query(
    `INSERT INTO entries (id, competition_id, category_id, status, contact_email,
       registered_by_account_id, registered_via, created_at, updated_at)
     SELECT $1, $2, id, 'registered', $3, $4, $5, $6, $6 FROM categories
      WHERE competition_id = $2 ORDER BY id LIMIT 1`,
    [entryId, competition, contact, by, via, START],
  );
  await db.pool().query(
    `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
     VALUES ($1, $1, $2, 1, $3, $3)`,
    [entryId, personId, START],
  );
}
/** One message, to the entry's contact and participant Mikko, who are the same. */
const storeOne = async (site = siteUrl) => {
  await addEntry(mikkoEntry, mikko, "mikko.rantanen@example.com", {
    by: mikkoAccount,
    via: "self",
  });
  await store({ id: "entriesChanged", created: [mikkoEntry] }, site);
};

interface Row extends Record<string, unknown> {
  id: string;
  status: string;
  attempts: number;
  recipient_kind: string;
  recipient_id: string;
  recipient_email: string | null;
  next_attempt_at: Date | null;
  finished_at: Date | null;
  provider_message_id: string | null;
}
const rows = async () =>
  (await db.pool().query<Row>("SELECT * FROM outbound_messages ORDER BY id")).rows;
const only = async () => {
  const all = await rows();
  assert.equal(all.length, 1);
  return all[0] as Row;
};
/** "kind:recipient" → status. */
const statuses = async () =>
  Object.fromEntries(
    (await rows()).map((row) => [`${row.recipient_kind}:${row.recipient_id}`, row.status]),
  );

/** Mailpit's send operation on a free port, which can be stopped and started again. */
async function fakeMailpit() {
  const emails: { To: { Email: string }[]; Subject: string; Text: string }[] = [];
  let port = 0;
  let server: Server | undefined;
  const start = async () => {
    server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString()));
      request.on("end", () => {
        assert.equal(`${String(request.method)} ${String(request.url)}`, "POST /api/v1/send");
        emails.push(JSON.parse(body) as (typeof emails)[number]);
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify({ ID: `mailpit-${String(emails.length)}` }));
      });
    });
    await new Promise<void>((resolve) => server?.listen(port, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  };
  const stop = async () => {
    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve));
  };
  await start();
  return { emails, start, stop, url: `http://127.0.0.1:${String(port)}` };
}

describe("email outbox", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    await removeGeneratedEntries(db.pool());
  });
  beforeEach(async () => {
    clock.set(START);
    lines.length = 0;
    const pool = db.pool();
    await pool.query("DELETE FROM outbound_messages");
    await pool.query("DELETE FROM entry_participants WHERE entry_id = ANY($1::uuid[])", [
      [eetuEntry, iidaEntry, mikkoEntry],
    ]);
    await pool.query("DELETE FROM entries WHERE id = ANY($1::uuid[])", [
      [eetuEntry, iidaEntry, mikkoEntry],
    ]);
    await pool.query("UPDATE accounts SET status = 'active' WHERE id = ANY($1::uuid[])", [
      [sanna, iidaAccount, mikkoAccount],
    ]);
    for (const child of [eetu, iida]) await setDelegationStatus(pool, child, "active");
  });

  describe("sending", () => {
    it("AC-NTF-006: a cancellation succeeds while Mailpit is down, and its messages arrive when it is back", async () => {
      const mailpit = await fakeMailpit();
      await mailpit.stop();
      await addEntry(iidaEntry, iida, CLUB);
      // The sample competition is cancelled already: published again for this test.
      await db.pool().query(
        `UPDATE competitions SET status = 'published', cancelled_at = NULL,
           cancelled_by_account_id = NULL, cancellation_reason_fi = NULL,
           cancellation_reason_en = NULL WHERE id = $1`,
        [competition],
      );
      const transactions = createTransactionRunner(db.pool());
      const identity = await localIdentity(clock, transactions);
      const app = createApp({
        routes,
        services: {
          clock,
          identity,
          transactions,
          db: db.pool(),
          notifications: createNotifications({
            clock,
            delivery: outboxDelivery({ clock, siteUrl }),
          }),
        },
        logSink: (line) => lines.push(line),
      });
      const authorization = `Bearer ${(await identity.signIn(leena)).accessToken}`;
      const page = await app.request(`/api/v1/manage/competitions/${competition}`, {
        headers: { authorization },
      });
      const response = await app.request(`/api/v1/competitions/${competition}/cancel`, {
        method: "POST",
        headers: {
          authorization,
          "content-type": "application/json",
          "if-match": page.headers.get("etag") ?? "",
        },
        body: JSON.stringify({
          reason: { fi: "Kilpailupaikka ei ole käytettävissä.", en: "The venue is closed." },
        }),
      });
      try {
        assert.equal(response.status, 200, await response.text());
        const email = mailpitAdapter(mailpit.url);
        const stored = await rows();
        assert.ok(stored.length >= 4);
        const down = await sender(email).sendDue();
        assert.deepEqual(down, { sent: 0, dropped: 0, waiting: stored.length, failed: 0 });
        assert.deepEqual(new Set(Object.values(await statuses())), new Set(["queued"]));

        await mailpit.start();
        clock.advance(MINUTE - 1);
        assert.equal((await sender(email).sendDue()).sent, 0, "not before a minute has passed");
        clock.advance(1);
        assert.equal((await sender(email).sendDue()).sent, stored.length);
        assert.deepEqual(
          mailpit.emails.flatMap((sent) => sent.To.map((to) => to.Email)).sort(),
          stored.map((row) => row.recipient_email).sort(),
        );
        for (const expected of [SANNA, IIDA, CLUB, "leena.virtanen@example.com"]) {
          assert.equal(mailpit.emails.filter((sent) => sent.To[0]?.Email === expected).length, 1);
        }
        assert.match(mailpit.emails[0]?.Subject ?? "", /^Kilpailu on peruttu: /);
        for (const row of await rows()) {
          assert.equal(row.status, "sent");
          assert.match(row.provider_message_id ?? "", /^mailpit-\d+$/);
          assert.deepEqual(row.finished_at, clock.now());
        }
        assert.doesNotMatch(lines.join("\n"), /@|Lehtinen|Kilpailupaikka/);
      } finally {
        await mailpit.stop();
      }
    });

    it("AC-NTF-006: a row holds IDs and the address only, and a rolled-back change stores none", async () => {
      await addEntry(iidaEntry, iida, CLUB);
      await store({ id: "entriesChanged", created: [iidaEntry] });
      for (const { recipient_email, ...row } of await rows()) {
        assert.match(String(recipient_email), /@example\.com$/);
        assert.doesNotMatch(JSON.stringify(row), /@|Iida|Lehtinen/);
      }
      await db.pool().query("DELETE FROM outbound_messages");
      const notifications = createNotifications({
        clock,
        delivery: outboxDelivery({ clock, siteUrl }),
      });
      await assert.rejects(
        createTransactionRunner(db.pool()).write("test.notify", async (tx) => {
          await notifications.notify(tx, { id: "entriesChanged", created: [iidaEntry] });
          throw new Error("rolled back");
        }),
        /rolled back/,
      );
      assert.deepEqual(await rows(), []);
    });

    it("AC-NTF-006: two senders that read the same message at once send it once", async () => {
      await storeOne();
      // Both have read the waiting message before either of them claims it.
      let reading = 2;
      const bothRead = Promise.withResolvers<undefined>();
      const retries: RetryInfo[] = [];
      const overlapping = (): TransactionRunner => {
        const runner = createTransactionRunner(db.pool(), {
          onRetry: (info) => retries.push(info),
        });
        let first = true;
        return {
          write: (name, fn) =>
            runner.write(name, (tx) =>
              fn({
                query: async <R extends Record<string, unknown>>(
                  text: string,
                  values?: unknown[],
                ) => {
                  const result = await tx.query<R>(text, values);
                  if (first && text.includes("FROM outbound_messages")) {
                    first = false;
                    assert.equal(result.rows.length, 1);
                    if (--reading === 0) bothRead.resolve(undefined);
                    await bothRead.promise;
                  }
                  return result;
                },
              }),
            ),
        };
      };
      const mail = recorder();
      const results = await Promise.all([
        sender(mail.email, { transactions: overlapping() }).sendDue(),
        sender(mail.email, { transactions: overlapping() }).sendDue(),
      ]);
      assert.equal(mail.emails.length, 1);
      assert.deepEqual(results.map((result) => result.sent).sort(), [0, 1]);
      assert.deepEqual(
        retries.map((retry) => [retry.name, retry.code]),
        [["notifications.claim", "40001"]],
      );
      assert.equal((await only()).attempts, 1);
    });

    it("AC-NTF-006: two senders share many messages, and each is sent once", async () => {
      await addEntry(iidaEntry, iida, CLUB);
      for (let n = 0; n < 8; n += 1) await store({ id: "entriesChanged", created: [iidaEntry] });
      const mail = recorder();
      const [a, b] = await Promise.all([
        sender(mail.email).sendDue(),
        sender(mail.email).sendDue(),
      ]);
      const count = (await rows()).length;
      assert.equal(count, 24);
      assert.equal(mail.emails.length, count);
      assert.equal(a.sent + b.sent, count);
    });

    it("AC-NTF-006: another sender leaves a message that is being sent", async () => {
      await storeOne();
      const other = recorder();
      const mine = recorder();
      await sender({
        send: async (email, signal) => {
          clock.advance(4 * MINUTE);
          assert.equal((await sender(other.email).sendDue()).sent, 0);
          return mine.email.send(email, signal);
        },
      }).sendDue();
      assert.equal(other.emails.length, 0);
      assert.equal(mine.emails.length, 1);
      assert.equal((await only()).status, "sent");
    });

    it("AC-NTF-006: a sender with another site address does not send it", async () => {
      await storeOne("http://localhost:5999");
      const mail = recorder();
      await sender(mail.email).sendDue();
      assert.equal(mail.emails.length, 0);
      assert.equal((await only()).attempts, 0);
      await sender(mail.email, { siteUrl: "http://localhost:5999" }).sendDue();
      assert.equal(mail.emails.length, 1);
    });

    it("BR-NTF-008: after a crash between sending and recording, it is sent again when the hold ends", async () => {
      await storeOne();
      const real = createTransactionRunner(db.pool());
      const crashing: TransactionRunner = {
        write: (name, fn) =>
          name === "notifications.record"
            ? Promise.reject(new Error("the process died"))
            : real.write(name, fn),
      };
      const mail = recorder();
      await assert.rejects(sender(mail.email, { transactions: crashing }).sendDue(), /died/);
      assert.equal(mail.emails.length, 1);
      assert.equal((await only()).status, "queued");

      clock.advance(5 * MINUTE - 1);
      await sender(mail.email).sendDue();
      assert.equal(mail.emails.length, 1, "still held");
      clock.advance(1);
      await sender(mail.email).sendDue();
      assert.equal(mail.emails.length, 2, "twice, but not lost");
      assert.deepEqual([(await only()).status, (await only()).attempts], ["sent", 2]);
      await sender(mail.email).sendDue();
      assert.equal(mail.emails.length, 2);
    });

    it("BR-NTF-008: a sender whose hold has ended does not overwrite the next one's result", async () => {
      await storeOne();
      const next = recorder();
      await sender({
        send: async () => {
          clock.advance(5 * MINUTE);
          await sender(next.email).sendDue();
          throw new EmailError(code("mailpit_unreachable"));
        },
      }).sendDue();
      assert.equal(next.emails.length, 1);
      assert.deepEqual([(await only()).status, (await only()).attempts], ["sent", 2]);
    });

    it("BR-NTF-008: waits 1 minute, doubling to an hour, and gives up after 24 hours", async () => {
      await storeOne();
      // No sender ran for two days: that is not a failed sending.
      clock.advance(48 * HOUR);
      const first = clock.now().getTime();
      const waits: number[] = [];
      for (;;) {
        const attemptAt = clock.now();
        const result = await sender(failing).sendDue();
        const row = await only();
        if (result.failed) {
          assert.equal(row.status, "failed");
          assert.deepEqual(row.finished_at, attemptAt);
          break;
        }
        assert.ok(attemptAt.getTime() - first < 24 * HOUR);
        assert.ok(row.next_attempt_at);
        waits.push((row.next_attempt_at.getTime() - attemptAt.getTime()) / MINUTE);
        clock.set(row.next_attempt_at);
      }
      assert.deepEqual(waits.slice(0, 8), [1, 2, 4, 8, 16, 32, 60, 60]);
      assert.ok(waits.every((wait) => wait <= 60));
      const total = clock.now().getTime() - first;
      assert.ok(total >= 24 * HOUR && total <= 25 * HOUR);
      assert.equal(lines.filter((line) => line.includes("message.given_up")).length, 1);
      const mail = recorder();
      clock.advance(HOUR);
      await sender(mail.email).sendDue();
      assert.equal(mail.emails.length, 0);
    });

    it("BR-NTF-008: a sending has a time limit, also when the adapter ignores it", async () => {
      await storeOne();
      const result = await sender(
        { send: () => new Promise(() => undefined) },
        { timeLimitMs: 30 },
      ).sendDue();
      assert.equal(result.waiting, 1);
      assert.match(lines.join("\n"), /"reason":"time_limit"/);
    });

    it("one message that can't be made doesn't stop the others", async () => {
      await storeOne();
      await store({ id: "entriesChanged", created: [mikkoEntry] });
      const [bad] = await rows();
      await db.pool().query("UPDATE outbound_messages SET event = '{}' WHERE id = $1", [bad?.id]);
      const mail = recorder();
      assert.deepEqual(await sender(mail.email).sendDue(), {
        sent: 1,
        dropped: 0,
        waiting: 1,
        failed: 0,
      });
      const row = (await rows()).find(({ id }) => id === bad?.id);
      assert.deepEqual([row?.status, row?.attempts], ["queued", 1]);
      assert.deepEqual(row?.next_attempt_at, new Date(START.getTime() + MINUTE));
    });

    it("hard rule 2: an error that repeats the address is logged as a code", async () => {
      await storeOne();
      await sender({
        send: (email) => Promise.reject(new Error(`550 no mailbox ${email.to}`)),
      }).sendDue();
      const line = lines.find((text) => text.includes("message.sending_failed")) ?? "";
      assert.match(line, /"reason":"unexpected_error"/);
      // Random ids and the time can hold "550" by chance: whole values of those shapes are left out.
      const logged = lines.join("\n").replace(GENERATED, '""');
      assert.doesNotMatch(logged, /@|mikko|rantanen|550|rejectedFields/i);
    });
  });

  describe("checked again when sent", () => {
    it("AC-NTF-007: a guardian gets nothing from the 18th birthday; the child and the contact do", async () => {
      clock.set(eveOf18);
      await addEntry(iidaEntry, iida, CLUB);
      await store({ id: "entriesChanged", created: [iidaEntry] });
      assert.equal((await rows()).length, 3);
      clock.set(midnight);
      const mail = recorder();
      await sender(mail.email).sendDue();
      assert.deepEqual(mail.to(), [IIDA, CLUB]);
      assert.deepEqual(await statuses(), {
        [`account:${sanna}`]: "dropped",
        [`account:${iidaAccount}`]: "sent",
        [`entry_contact:${iidaEntry}`]: "sent",
      });
    });

    it("AC-NTF-007: a minute earlier the guardian still gets it", async () => {
      clock.set(eveOf18);
      await addEntry(iidaEntry, iida, CLUB);
      await store({ id: "entriesChanged", created: [iidaEntry] });
      clock.advance(MINUTE);
      const mail = recorder();
      await sender(mail.email).sendDue();
      assert.deepEqual(mail.to(), [IIDA, SANNA, CLUB]);
    });

    it("AC-NTF-007: the child's own cancellation notice is kept although the rule finds minors only", async () => {
      clock.set(eveOf18);
      await addEntry(iidaEntry, iida, CLUB);
      const event = { id: "competitionCancelled", competitionId: competition } as const;
      await store(event);
      const mail = recorder();
      clock.set(midnight);
      await sender(mail.email).sendDue();
      assert.ok(mail.to().includes(IIDA) && mail.to().includes(CLUB));
      assert.ok(!mail.to().includes(SANNA));
    });

    it("AC-NTF-007: a dropped guardian with the contact address is told as the contact, of that entry only", async () => {
      clock.set(eveOf18);
      await addEntry(iidaEntry, iida, "Sanna.Lehtinen@example.com");
      await addEntry(eetuEntry, eetu, CLUB);
      await store({ id: "entriesChanged", created: [iidaEntry, eetuEntry] });
      clock.set(midnight);
      await setDelegationStatus(db.pool(), eetu, "revoked");
      const mail = recorder();
      await sender(mail.email).sendDue();
      const [toSanna, ...more] = mail.emails.filter((sent) => sent.to === SANNA);
      assert.equal(more.length, 0);
      assert.match(toSanna?.text ?? "", /Iida Lehtinen/);
      assert.doesNotMatch(toSanna?.text ?? "", /Eetu/);
    });

    it("AC-NTF-007: one still found is told only of the records found now", async () => {
      await addEntry(iidaEntry, iida, CLUB);
      await addEntry(eetuEntry, eetu, CLUB);
      await store({ id: "entriesChanged", created: [iidaEntry, eetuEntry] });
      await setDelegationStatus(db.pool(), iida, "revoked");
      const mail = recorder();
      await sender(mail.email).sendDue();
      const text = mail.emails.find((sent) => sent.to === SANNA)?.text ?? "";
      assert.match(text, /Eetu Lehtinen/);
      assert.doesNotMatch(text, /Iida/);
    });

    it("BR-NTF-009: a pending, rejected, revoked or expired link gives nothing", async () => {
      await addEntry(eetuEntry, eetu, CLUB);
      for (const status of ["requested", "rejected", "revoked", "expired"] as const) {
        await db.pool().query("DELETE FROM outbound_messages");
        await setDelegationStatus(db.pool(), eetu, "active");
        await store({ id: "entriesChanged", created: [eetuEntry] });
        await setDelegationStatus(db.pool(), eetu, status);
        const mail = recorder();
        await sender(mail.email).sendDue();
        assert.deepEqual(mail.to(), [CLUB], status);
      }
    });

    it("BR-NTF-009: the rule runs again on every attempt", async () => {
      await addEntry(eetuEntry, eetu, CLUB);
      await store({ id: "entriesChanged", created: [eetuEntry] });
      await sender(failing).sendDue();
      await setDelegationStatus(db.pool(), eetu, "revoked");
      clock.advance(MINUTE);
      const mail = recorder();
      await sender(mail.email).sendDue();
      assert.deepEqual(mail.to(), [CLUB]);
    });

    it("BR-NTF-009: a disabled account gets nothing, and nobody is added", async () => {
      await setDelegationStatus(db.pool(), iida, "revoked");
      await addEntry(iidaEntry, iida, CLUB);
      await store({ id: "entriesChanged", created: [iidaEntry] });
      await setDelegationStatus(db.pool(), iida, "active");
      await db
        .pool()
        .query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [iidaAccount]);
      const mail = recorder();
      await sender(mail.email).sendDue();
      assert.deepEqual(mail.to(), [CLUB]);
    });

    it("BR-NTF-009: a removed Competition Manager gets nothing, also as an entry's contact", async () => {
      await addEntry(mikkoEntry, mikko, "leena.virtanen@example.com", {
        by: mikkoAccount,
        via: "self",
      });
      await store({ id: "entriesWithdrawnLate", entryIds: [mikkoEntry] });
      const before = await rows();
      assert.ok(before.some((row) => row.recipient_id === leena));
      const removed = "UPDATE competition_staff SET removed_at = $1 WHERE account_id = $2";
      await db.pool().query(removed, [clock.now(), leena]);
      try {
        const mail = recorder();
        await sender(mail.email).sendDue();
        assert.ok(!mail.to().includes("leena.virtanen@example.com"));
        assert.equal((await statuses())[`account:${leena}`], "dropped");
      } finally {
        await db.pool().query(removed, [null, leena]);
      }
    });
  });

  describe("secret links", () => {
    const invitation = id("4981");
    const token = id("4982");
    const hashOf = (value: string) => createHash("sha256").update(value).digest("hex");
    /** Test only: a small invitation notice. claim-invitations.test.ts tests the real one. */
    const definitions: Catalog = {
      ...catalog,
      competitionCancelled: {
        ...catalog.competitionCancelled,
        recipients: async (tx) =>
          (
            await tx.query<{ id: string }>(
              "SELECT id FROM claim_invitations WHERE id = $1 AND status = 'pending'",
              [invitation],
            )
          ).rows.map((row) => ({
            recipient: { kind: "invitation", invitationId: row.id },
            records: { invitationId: [row.id] },
          })),
        secretLink: async (tx, { records, siteUrl: site, now }) => {
          const plain = randomBytes(32).toString("base64url");
          await tx.query(
            `UPDATE action_tokens SET token_hash = $2, expires_at = $3
              WHERE id = (SELECT token_id FROM claim_invitations WHERE id = $1)`,
            [records["invitationId"]?.[0], hashOf(plain), new Date(now.getTime() + 14 * 24 * HOUR)],
          );
          return `${site}/kutsu#${plain}`;
        },
        facts: () =>
          Promise.resolve({ competitionName: "", startsOn: "", reasonFi: "", reasonEn: null }),
        templates: {
          fi: (_facts, link) => ({ subject: "Kutsu", text: `Avaa: ${String(link)}` }),
          en: (_facts, link) => ({ subject: "Invitation", text: `Open: ${String(link)}` }),
        },
      },
    };
    const invited = "eetu.lehtinen@example.com";
    const tokenRow = async () =>
      (
        await db
          .pool()
          .query<{ token_hash: string | null; expires_at: Date }>(
            "SELECT token_hash, expires_at FROM action_tokens WHERE id = $1",
            [token],
          )
      ).rows[0];

    beforeEach(async () => {
      await db.pool().query("DELETE FROM claim_invitations");
      await db.pool().query("DELETE FROM action_tokens");
      await db.pool().query(
        `INSERT INTO action_tokens (id, purpose, subject_id, expires_at, created_at, updated_at)
         VALUES ($1, 'claim_invitation', $2, $3, $4, $4)`,
        [token, invitation, new Date(START.getTime() + 14 * 24 * HOUR), START],
      );
      await db.pool().query(
        `INSERT INTO claim_invitations (id, person_id, kind, email, invited_by_account_id,
           token_id, status, created_at, updated_at)
         VALUES ($1, $2, 'guardian_invite', $3, $4, $5, 'pending', $6, $6)`,
        [invitation, eetu, invited, sanna, token, START],
      );
      await createTransactionRunner(db.pool()).write("test.enqueue", (tx) =>
        outboxDelivery({ clock, siteUrl }).enqueue(
          tx,
          { id: "competitionCancelled", competitionId: competition },
          [
            {
              notificationId: "competitionCancelled",
              recipient: { kind: "invitation", invitationId: invitation },
              language: "fi",
              records: { invitationId: [invitation] },
            },
          ],
        ),
      );
    });
    const tokenIn = (email: Email | undefined) =>
      /^Avaa: http:\/\/localhost:5442\/kutsu#(\S+)$/.exec(email?.text ?? "")?.[1] ?? "";

    it("BR-NTF-010: the link is made when the message is sent, and only its hash is stored", async () => {
      assert.equal((await tokenRow())?.token_hash, null);
      clock.advance(HOUR);
      const mail = recorder();
      await sender(mail.email, { definitions }).sendDue();
      assert.deepEqual(mail.to(), [invited]);
      const plain = tokenIn(mail.emails[0]);
      assert.equal(plain.length, 43);
      assert.equal((await tokenRow())?.token_hash, hashOf(plain));
      assert.deepEqual(
        (await tokenRow())?.expires_at,
        new Date(clock.now().getTime() + 14 * 24 * HOUR),
      );
      assert.ok(!JSON.stringify(await rows()).includes(plain));
      assert.ok(!lines.join("\n").includes(plain));
      assert.doesNotMatch(lines.join("\n"), /@/);
    });

    it("BR-NTF-010: a retry makes a new link, and only the newer one works", async () => {
      const lost: Email[] = [];
      await sender(
        {
          send: (email) => {
            lost.push(email);
            return Promise.reject(new Error(email.text));
          },
        },
        { definitions },
      ).sendDue();
      clock.advance(MINUTE);
      const mail = recorder();
      await sender(mail.email, { definitions }).sendDue();
      assert.notEqual(tokenIn(lost[0]), tokenIn(mail.emails[0]));
      assert.equal((await tokenRow())?.token_hash, hashOf(tokenIn(mail.emails[0])));
      assert.ok(!lines.join("\n").includes(tokenIn(lost[0])));
    });

    it("BR-NTF-010: an invitation revoked before sending gets no link and no message", async () => {
      await db
        .pool()
        .query("UPDATE claim_invitations SET status = 'revoked', email = NULL WHERE id = $1", [
          invitation,
        ]);
      const mail = recorder();
      await sender(mail.email, { definitions }).sendDue();
      assert.equal(mail.emails.length, 0);
      assert.equal((await tokenRow())?.token_hash, null);
      assert.equal((await only()).status, "dropped");
    });
  });
});
