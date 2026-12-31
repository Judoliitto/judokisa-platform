// Invitations to a person's own login, from the invitation to the account (features/
// identity-accounts.md BR-ID-018, BR-ID-019, ADR-0012 §3). Messages go through the real outbox and
// sender to a list, and the link is read from the message as its recipient would.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { setTimeout } from "node:timers/promises";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type ConnectionSource,
  type TransactionRunner,
} from "@judokisa/db";
import { onDsql, throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { EmailError, type Email } from "../../src/notifications/email.ts";
import { outboxDelivery } from "../../src/notifications/outbox.ts";
import { inviteAt18 } from "../../src/accounts/system-invitations.ts";
import { createSender } from "../../src/notifications/sender.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { routes } from "../../src/routes/index.ts";
import { insertDelegation, setDelegationStatus } from "../delegation-rows.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { code } from "@judokisa/log";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const START = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(START);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const siteUrl = "http://localhost:5445";

const id = (tail: string) => `0193a5c0-0000-7000-8000-00000000${tail}`;
/** Sample people (sample-data.md §1). Everybody but Eetu has an account. */
const people = { sanna: "4000", eetu: "4001", iida: "4002", mikko: "4003", kaisa: "4008" } as const;
type Name = keyof typeof people;
const person = (name: Name) => id(people[name]);
const account = (name: Name) => id(people[name].replace(/^40/, "41"));
const eetu = person("eetu");
const invited = "eetu.lehtinen@example.com";
const home = "koti@example.com";

/** Everything a test may change, put back before the next one. */
const TABLES = [
  "persons",
  "accounts",
  "local_identities",
  "sessions",
  "federation_roles",
  "club_memberships",
  "delegations",
  "claim_invitations",
  "action_tokens",
  "outbound_messages",
  "audit_entries",
  "competition_creation_results",
];

const lines: string[] = [];
const logSink = (line: string) => void lines.push(line);
let emails: Email[] = [];
let failSending = false;
let transactions: TransactionRunner;
let identity: LocalIdentity;

const query = <Row extends Record<string, unknown>>(sql: string, values: unknown[] = []) =>
  db
    .pool()
    .query<Row>(sql, values)
    .then(({ rows }) => rows);

function api(writes: TransactionRunner = transactions) {
  const delivery = outboxDelivery({ clock, siteUrl });
  return createApp({
    routes,
    services: {
      clock,
      db: db.pool(),
      identity,
      transactions: writes,
      notifications: createNotifications({ clock, delivery }),
    },
    logSink,
  });
}

interface Answer {
  readonly status: number;
  readonly body: Record<string, unknown> & { readonly code?: string };
  readonly cookie: string | null;
}

async function post(
  path: string,
  body: unknown,
  { token, key, app = api() }: { token?: string; key?: string; app?: ReturnType<typeof api> } = {},
): Promise<Answer> {
  const response = await app.request(`/api/v1${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(key ? { "idempotency-key": key } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
    cookie: response.headers.get("set-cookie"),
  };
}
const outcome = ({ status, body }: Answer) => `${String(status)} ${body.code ?? "ok"}`;

const signedIn = async (name: Name) => (await identity.signInAccount(account(name))).accessToken;
/** The access token of somebody who signed in with an address that has no account. */
async function newIdentity(email: string) {
  const found = await identity.signInEmail(email);
  assert.equal(found.state, "needs_profile");
  return found.accessToken;
}

async function invite(
  by: Name = "sanna",
  email = invited,
  {
    child = eetu,
    key = randomUUID(),
    app = api(),
    verification = by === "kaisa" ? { check: "phone" } : {},
  }: { child?: string; key?: string; app?: ReturnType<typeof api>; verification?: object } = {},
) {
  return post(
    `/persons/${child}/claim-invitations`,
    { email, ...verification },
    {
      token: await signedIn(by),
      key,
      app,
    },
  );
}
const revoke = async (by: Name, invitationId: unknown) =>
  post(`/claim-invitations/${String(invitationId)}/revoke`, undefined, {
    token: await signedIn(by),
  });
const preview = (claimInvitationToken: string) =>
  post("/claim-invitations/preview", { claimInvitationToken });
const redeem = (token: string, claimInvitationToken: string, app = api()) =>
  post("/accounts", { claimInvitationToken }, { token, app });

/** Time passes with each sending, so that later rows have later IDs. */
async function send() {
  await createSender({
    clock,
    transactions,
    siteUrl,
    log: createLogger({ sink: logSink }),
    email: {
      send: (email) => {
        emails.push(email);
        if (failSending) return Promise.reject(new EmailError(code("time_limit")));
        return Promise.resolve(null);
      },
    },
  }).sendDue();
  clock.advance(1000);
}

/** The token of the last message that contained an invitation link. */
function lastToken(): string {
  const pattern = /^http:\/\/localhost:5445\/kutsu#([\w-]{43})$/m;
  const lastInvitation = emails.findLast(({ text }) => pattern.test(text));
  const link = pattern.exec(lastInvitation?.text ?? "");
  assert.ok(link?.[1], "the message has a link");
  return link[1];
}
async function invitedToken(by: Name = "sanna", email = invited) {
  assert.equal(outcome(await invite(by, email)), "201 ok");
  await send();
  return lastToken();
}

const invitations = () =>
  query<{ status: string; email: string | null; kind: string; token_hash: string | null }>(
    `SELECT v.status, v.email, v.kind, t.token_hash FROM claim_invitations v
       JOIN action_tokens t ON t.id = v.token_id ORDER BY v.id`,
  );
const statuses = async () => (await invitations()).map(({ status }) => status);
const eetuAccounts = () =>
  query<{ id: string; created_by: string; email: string }>(
    `SELECT a.id, a.created_by, i.email FROM accounts a
       JOIN local_identities i ON i.id = a.local_subject WHERE a.person_id = $1`,
    [eetu],
  );
const actions = async () =>
  (await query<{ action: string }>("SELECT action FROM audit_entries ORDER BY id")).map(
    ({ action }) => action,
  );
async function counts() {
  const [row] = await query(
    `SELECT (SELECT count(*) FROM accounts) AS accounts, (SELECT count(*) FROM persons) AS persons,
            (SELECT count(*) FROM delegations) AS delegations`,
  );
  return row;
}

/** A runner on the same database that calls `step` before each statement, on any connection. */
function runnerWith(step: (statement: string) => Promise<unknown>) {
  const source: ConnectionSource = {
    connect: async () => {
      const connection = await db.pool().connect();
      return {
        query: async (text, values) => {
          await step(text);
          return connection.query(text, values);
        },
        release: (destroy) => {
          connection.release(destroy);
        },
      };
    },
  };
  return createTransactionRunner(source);
}
/**
 * Both transactions wait for each other the first time they come to the statement. It must come
 * before their first lock on a shared row: one would otherwise wait for the other for ever.
 */
function meetingAt(statement: RegExp) {
  let arrived = 0;
  const both = Promise.withResolvers<undefined>();
  const runner = runnerWith((text) => {
    if (!statement.test(text) || arrived >= 2) return Promise.resolve();
    arrived += 1;
    if (arrived === 2) both.resolve(undefined);
    return both.promise;
  });
  return { runner, met: () => arrived === 2 };
}
/** Makes the change on another connection after the router's checks, before the transaction. */
function changedBefore(change: () => Promise<unknown>) {
  let done = false;
  return runnerWith(async (text) => {
    if (done || !text.startsWith("BEGIN")) return;
    done = true;
    await change();
  });
}

/** Makes the change on another connection once the transaction has taken its snapshot. */
function changedAfterSnapshot(change: () => Promise<unknown>) {
  let statements = 0;
  const runner = runnerWith(async (text) => {
    // BEGIN takes no snapshot; the first query does. Only the first attempt is disturbed.
    if (statements > 2 || (statements === 0 && !text.startsWith("BEGIN"))) return;
    if (statements++ === 2) await change();
  });
  return { runner, changed: () => statements > 2 };
}

const born = (date: string) =>
  query("UPDATE persons SET date_of_birth = $2 WHERE id = $1", [eetu, date]);
const endLinks = () => setDelegationStatus(db.pool(), eetu, "revoked");
const disable = (name: Name) =>
  query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [account(name)]);
const loseRole = (name: Name) =>
  query("DELETE FROM federation_roles WHERE account_id = $1", [account(name)]);

describe("own-login invitations", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool(), {
      forcedConflicts: [
        "claim_invitation.create",
        "claim_invitation.revoke",
        "claim_invitation.accept",
      ],
    });
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, createTransactionRunner(db.pool()));
    await snapshotTables(db.pool(), TABLES);
  });
  beforeEach(async () => {
    clock.set(START);
    lines.length = 0;
    emails = [];
    failSending = false;
    await restoreTables(db.pool(), TABLES);
  });

  it("AC-ID-007: a guardian invites a child of 9, whose account is linked to their person", async () => {
    const before = await counts();
    const made = await invite();
    assert.equal(made.status, 201);
    assert.deepEqual(Object.keys(made.body).sort(), ["createdAt", "email", "expiresAt", "id"]);
    assert.equal(made.body["email"], invited);
    await send();
    assert.deepEqual(
      emails.map((email) => email.to),
      [invited],
    );
    const token = lastToken();
    assert.deepEqual((await preview(token)).body, {
      personFirstName: "Eetu",
      inviterFirstName: "Sanna",
    });

    const created = await redeem(await newIdentity(invited), token);
    assert.equal(outcome(created), "201 ok");
    assert.deepEqual(Object.keys(created.body), ["accessToken"]);
    assert.match(created.cookie ?? "", /HttpOnly/);
    const [own, ...others] = await eetuAccounts();
    assert.deepEqual([own?.created_by, own?.email, others], ["guardian", invited, []]);
    const me = await api().request("/api/v1/me", {
      headers: { authorization: `Bearer ${String(created.body["accessToken"])}` },
    });
    assert.equal(me.status, 200);
    assert.match(await me.text(), new RegExp(eetu));

    // One new account and nothing else: no new person, claim or approval.
    assert.deepEqual(await counts(), {
      ...before,
      accounts: String(Number(before?.["accounts"]) + 1),
    });
    assert.deepEqual(await actions(), ["claim_invitation_created", "claim_invitation_accepted"]);
    // The address is erased, and the guardian is told.
    assert.deepEqual(
      (await invitations()).map(({ status, email }) => [status, email]),
      [["accepted", null]],
    );
    await send();
    assert.equal(emails.at(-1)?.to, "sanna.lehtinen@example.com");

    assert.equal(outcome(await preview(token)), "409 invitation_used");
    const again = await redeem(await newIdentity(home), token);
    assert.equal(outcome(again), "409 invitation_used");
    assert.equal((await eetuAccounts()).length, 1);
  });

  it("AC-ID-008: an address in use is refused, also the guardian's own", async () => {
    for (const email of ["sanna.lehtinen@example.com", " Sanna.Lehtinen@Example.com "])
      assert.equal(outcome(await invite("sanna", email)), "409 email_in_use");
    await send();
    assert.deepEqual([await statuses(), emails, await actions()], [[], [], []]);
  });

  it("AC-ADM-028: an Administrator records the check and sees each invitation in history", async () => {
    const lauri = id("4024");
    const sofia = id("4027");
    const email = "lauri.peltonen@example.com";
    const key = randomUUID();
    const refused = await invite("kaisa", email, { child: lauri, key, verification: {} });
    assert.equal(outcome(refused), "422 validation_failed");
    assert.deepEqual(refused.body["errors"], [{ pointer: "/check", code: "required" }]);
    const blankNote = await invite("kaisa", email, {
      child: lauri,
      key,
      verification: { check: "other", checkNote: " " },
    });
    assert.equal(outcome(blankNote), "422 validation_failed");
    assert.deepEqual(blankNote.body["errors"], [{ pointer: "/checkNote", code: "required" }]);
    await send();
    assert.deepEqual([await statuses(), emails, await actions()], [[], [], []]);

    const readAdmin = async (path: string) => {
      const response = await api().request(`/api/v1/users/${path}`, {
        headers: { authorization: `Bearer ${await signedIn("kaisa")}` },
      });
      assert.equal(response.status, 200);
      return (await response.json()) as Record<string, unknown>;
    };
    const first = await invite("kaisa", email, { child: lauri, key });
    assert.equal(outcome(first), "201 ok");
    assert.deepEqual((await invite("kaisa", email, { child: lauri, key })).body, first.body);
    assert.equal(
      outcome(await invite("kaisa", email, { child: lauri, key, verification: { check: "club" } })),
      "409 idempotency_key_reused",
    );
    const { id: firstId, createdAt, expiresAt } = first.body;
    const firstPage = await readAdmin(lauri);
    assert.deepEqual(firstPage["claimInvitation"], { id: firstId, createdAt, expiresAt });
    assert.doesNotMatch(JSON.stringify(firstPage), /lauri\.peltonen@example\.com/);
    await send();
    assert.deepEqual(
      emails.map(({ to }) => to),
      [email],
    );
    const firstLink = lastToken();

    const replacement = await invite("kaisa", email, { child: lauri });
    assert.equal(outcome(replacement), "201 ok");
    await send();
    const replacementLink = lastToken();
    assert.equal(outcome(await preview(firstLink)), "409 invitation_revoked");
    assert.equal(outcome(await revoke("kaisa", replacement.body["id"])), "204 ok");
    assert.equal(outcome(await preview(replacementLink)), "409 invitation_revoked");
    assert.equal((await readAdmin(lauri))["claimInvitation"], null);

    const overdue = await invite("kaisa", email, { child: lauri });
    assert.equal(outcome(overdue), "201 ok");
    const sentAt = clock.now();
    await send();
    const overdueLink = lastToken();
    clock.set(new Date(+sentAt + 14 * DAY));
    assert.equal((await readAdmin(lauri))["claimInvitation"], null);
    assert.equal(outcome(await preview(overdueLink)), "409 invitation_expired");
    const next = await invite("kaisa", email, {
      child: lauri,
      verification: { check: "other", checkNote: "Address confirmed with the club." },
    });
    assert.equal(outcome(next), "201 ok");
    await send();
    const nextLink = lastToken();
    assert.equal(outcome(await redeem(await newIdentity(email), nextLink)), "201 ok");
    assert.equal((await readAdmin(lauri))["claimInvitation"], null);

    const history = await readAdmin(`${lauri}/history`);
    const entries = history["items"] as { action: string; after: Record<string, unknown> }[];
    const invitationEntries = entries.filter(({ action }) =>
      action.startsWith("claim_invitation_"),
    );
    assert.deepEqual(invitationEntries.map(({ action }) => action).sort(), [
      "claim_invitation_accepted",
      "claim_invitation_created",
      "claim_invitation_created",
      "claim_invitation_created",
      "claim_invitation_created",
      "claim_invitation_expired",
      "claim_invitation_revoked",
      "claim_invitation_revoked",
    ]);
    assert.deepEqual(
      invitationEntries
        .filter(({ action }) => action === "claim_invitation_created")
        .map(({ after }) => [after["check"], after["checkNote"] ?? null]),
      [
        ["other", "Address confirmed with the club."],
        ["phone", null],
        ["phone", null],
        ["phone", null],
      ],
    );
    assert.doesNotMatch(JSON.stringify(history), /@|claimInvitationToken/);
    assert.doesNotMatch(lines.join("\n"), /@|Address confirmed with the club\./);
    const inviterHistory = await readAdmin(`${person("kaisa")}/history`);
    assert.doesNotMatch(JSON.stringify(inviterHistory), /claim_invitation_/);

    await send();
    const messages = emails.length;
    assert.equal(outcome(await invite("kaisa", email, { child: sofia })), "409 email_in_use");
    await send();
    assert.equal(emails.length, messages);
    assert.deepEqual(await statuses(), ["revoked", "revoked", "expired", "accepted"]);
  });

  it("rejects check fields from an Administrator who invites as a guardian", async () => {
    await query(
      "INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')",
      [id("4991"), account("sanna")],
    );
    const refused = await invite("sanna", invited, {
      verification: { check: "other", checkNote: "Address confirmed with the club." },
    });
    assert.equal(outcome(refused), "422 validation_failed");
    assert.deepEqual(refused.body["errors"], [
      { pointer: "/check", code: "invalid_value" },
      { pointer: "/checkNote", code: "invalid_value" },
    ]);
    assert.deepEqual(await statuses(), []);
    assert.equal(outcome(await invite()), "201 ok");
    assert.equal((await invitations())[0]?.kind, "guardian_invite");
  });

  it("AC-ID-009: an expired invitation creates nothing", async () => {
    clock.set(new Date("2026-11-01T10:00:00+02:00"));
    const token = await invitedToken();
    clock.set(new Date("2026-11-15T09:59:59+02:00"));
    assert.equal((await preview(token)).status, 200);
    clock.set(new Date("2026-11-15T10:00:00+02:00"));
    assert.equal(outcome(await preview(token)), "409 invitation_expired");
    clock.set(START);
    const before = await counts();
    assert.equal(
      outcome(await redeem(await newIdentity(invited), token)),
      "409 invitation_expired",
    );
    assert.deepEqual(await counts(), before);
  });

  it("AC-NTF-008: the secret link exists only in the message", async () => {
    const made = await invite();
    assert.deepEqual(
      (await invitations()).map(({ token_hash }) => token_hash),
      [null],
    );
    // The 14 days start again when the message is sent.
    clock.set(new Date(+START + DAY));
    await send();
    const token = lastToken();
    const [row] = await query<{ expires_at: Date }>("SELECT expires_at FROM action_tokens");
    assert.equal(+(row?.expires_at ?? 0), +START + 15 * DAY);
    const hash = createHash("sha256").update(token).digest("hex");
    assert.deepEqual(
      (await invitations()).map(({ token_hash }) => token_hash),
      [hash],
    );
    assert.equal((await preview(token)).status, 200);
    const identityToken = await newIdentity(home);
    const answers = [made, await redeem(identityToken, token), await redeem(identityToken, token)];

    assert.doesNotMatch(JSON.stringify(answers), new RegExp(`${token}|${hash}`));
    for (const table of TABLES) {
      const saved = JSON.stringify(await query(`SELECT * FROM ${table}`));
      assert.ok(!saved.includes(token), table);
      if (table !== "action_tokens") assert.ok(!saved.includes(hash), table);
    }
    const audit = JSON.stringify(await query("SELECT * FROM audit_entries"));
    assert.doesNotMatch(audit, /@|Eetu|Lehtinen/);
    const logged = lines.join("\n");
    assert.match(logged, /claim_invitation\.created[^]*claim_invitation\.accepted/);
    assert.ok(!logged.includes(token) && !logged.includes(hash));
    assert.doesNotMatch(logged, /@|Eetu|Sanna|Lehtinen/);
  });

  it("AC-NTF-008: nothing is sent when it is revoked before the message leaves", async () => {
    const made = await invite();
    assert.equal((await revoke("sanna", made.body["id"])).status, 204);
    await send();
    assert.deepEqual(emails, []);
    assert.deepEqual(await invitations(), [
      { status: "revoked", email: null, kind: "guardian_invite", token_hash: null },
    ]);
  });

  it("a retried message has a new link, and the earlier one stops working", async () => {
    await invite();
    failSending = true;
    await send();
    const first = lastToken();
    // The message may have arrived although the sending failed.
    assert.equal((await preview(first)).status, 200);
    failSending = false;
    clock.set(new Date(+START + HOUR));
    await send();
    const second = lastToken();
    assert.notEqual(second, first);
    assert.equal(outcome(await preview(first)), "404 not_found");
    const child = await newIdentity(invited);
    assert.equal(outcome(await redeem(child, first)), "404 not_found");
    assert.equal(outcome(await redeem(child, second)), "201 ok");
  });

  describe("BR-ID-018: who may invite whom", () => {
    it("a guardian or an Administrator, and nobody else", async () => {
      assert.equal(outcome(await invite("iida")), "404 not_found");
      // A representative of the child's club sees them.
      await query(
        `INSERT INTO club_memberships (id, person_id, club_id, representative, status)
         SELECT $1, $2, club_id, false, 'confirmed' FROM club_memberships
          WHERE person_id = $3 AND representative`,
        [id("4990"), eetu, person("mikko")],
      );
      assert.equal(outcome(await invite("mikko")), "403 forbidden");
      for (const type of ["coach", "trusted_helper"] as const)
        await insertDelegation(
          db.pool(),
          id(type === "coach" ? "4991" : "4992"),
          person("iida"),
          eetu,
          { type },
        );
      assert.equal(outcome(await invite("iida")), "404 not_found");
      const anonymous = await post(`/persons/${eetu}/claim-invitations`, { email: home });
      assert.equal(outcome(anonymous), "401 unauthenticated");
      assert.deepEqual(await statuses(), []);
    });

    it("an Administrator's invitation names nobody and works at any age", async () => {
      await born("2000-01-01");
      const token = await invitedToken("kaisa");
      assert.deepEqual((await preview(token)).body, {
        personFirstName: "Eetu",
        inviterFirstName: null,
      });
      assert.equal(outcome(await redeem(await newIdentity(invited), token)), "201 ok");
      assert.equal((await eetuAccounts())[0]?.created_by, "administrator");
    });

    it("BR-ID-043: the account made from the invitation at 18 is marked as such", async () => {
      await born("2000-01-01");
      await endLinks();
      await query("UPDATE persons SET email = $2 WHERE id = $1", [eetu, invited]);
      await transactions.write("test.invite_at_18", (tx) =>
        inviteAt18(
          tx,
          {
            notifications: createNotifications({
              clock,
              delivery: outboxDelivery({ clock, siteUrl }),
            }),
          },
          { personId: eetu, via: "job:family" },
          clock.now(),
        ),
      );
      await send();
      assert.equal(outcome(await redeem(await newIdentity(invited), lastToken())), "201 ok");
      assert.equal((await eetuAccounts())[0]?.created_by, "claim_invitation");
    });

    it("a guardian whose rights end after the router's check can't invite", async () => {
      const app = api(changedBefore(endLinks));
      assert.equal(outcome(await invite("sanna", invited, { app })), "404 not_found");
      assert.deepEqual(await statuses(), []);
    });

    const ends: [string, Name, () => Promise<unknown>, string][] = [
      ["a guardian whose link ends", "sanna", endLinks, "404 not_found"],
      ["a guardian whose child turns 18", "sanna", () => born("2008-11-22"), "404 not_found"],
      ["an Administrator who loses the role", "kaisa", () => loseRole("kaisa"), "404 not_found"],
      ["a disabled guardian", "sanna", () => disable("sanna"), "401 unauthenticated"],
      ["a disabled Administrator", "kaisa", () => disable("kaisa"), "401 unauthenticated"],
    ];
    for (const [who, by, change, expected] of ends) {
      it(`${who} after the transaction's snapshot can't invite`, async () => {
        await invite("sanna", home);
        const race = changedAfterSnapshot(change);
        const answer = await invite(by, invited, { app: api(race.runner) });
        assert.ok(race.changed());
        assert.equal(outcome(answer), expected);
        // The earlier invitation isn't replaced.
        assert.deepEqual(
          (await invitations()).map(({ status, email }) => [status, email]),
          [["pending", home]],
        );
      });
    }

    it("only a person without an account, whatever the address", async () => {
      const answer = await invite("sanna", "sanna.lehtinen@example.com", { child: person("iida") });
      assert.equal(outcome(answer), "409 person_has_account");
    });

    it("the address is checked", async () => {
      const token = await signedIn("sanna");
      const path = `/persons/${eetu}/claim-invitations`;
      const refused = async (body: unknown) => {
        const { body: answer } = await post(path, body, { token, key: randomUUID() });
        const [issue] = answer["errors"] as { pointer: string; code: string }[];
        return `${String(answer["code"])} ${String(issue?.pointer)} ${String(issue?.code)}`;
      };
      assert.equal(await refused({}), "validation_failed /email required");
      assert.equal(await refused({ email: "eetu" }), "validation_failed /email invalid_email");
      assert.equal(
        await refused({ email: `${"a".repeat(250)}@example.com` }),
        "validation_failed /email too_long",
      );
      assert.equal(await refused({ email: home, kind: "x" }), "unknown_field /kind unknown_field");
      const noKey = await post(path, { email: home }, { token });
      assert.equal(outcome(noKey), "400 malformed_request");
    });
  });

  it("BR-API-005: a repeated request makes no second invitation", async () => {
    const key = randomUUID();
    const first = await invite("sanna", invited, { key });
    const second = await invite("sanna", invited, { key });
    assert.deepEqual([second.status, second.body], [first.status, first.body]);
    assert.deepEqual(await statuses(), ["pending"]);
    assert.equal(outcome(await invite("sanna", home, { key })), "409 idempotency_key_reused");
    await revoke("sanna", first.body["id"]);
    assert.equal(outcome(await invite("sanna", invited, { key })), "409 invitation_not_pending");
    const remembered = await query("SELECT * FROM competition_creation_results");
    assert.doesNotMatch(JSON.stringify(remembered), /@/);
  });

  it("BR-ID-019: a new invitation revokes the earlier one", async () => {
    const first = await invitedToken();
    const second = await invitedToken("kaisa", home);
    assert.equal(outcome(await preview(first)), "409 invitation_revoked");
    assert.equal((await preview(second)).status, 200);
    assert.deepEqual(
      (await invitations()).map(({ status, email }) => [status, email]),
      [
        ["revoked", null],
        ["pending", home],
      ],
    );
    assert.deepEqual((await actions()).sort(), [
      "claim_invitation_created",
      "claim_invitation_created",
      "claim_invitation_revoked",
    ]);
  });

  it("an overdue invitation is ended as expired before a new one", async () => {
    const first = await invitedToken();
    clock.set(new Date(+START + 14 * DAY));
    const second = await invitedToken();
    assert.deepEqual(await statuses(), ["expired", "pending"]);
    assert.equal(outcome(await preview(first)), "409 invitation_expired");
    assert.equal((await preview(second)).status, 200);
  });

  it("BR-ID-019: any guardian or an Administrator revokes, others get 404", async () => {
    await insertDelegation(db.pool(), id("4991"), person("iida"), eetu);
    for (const by of ["iida", "kaisa"] as const) {
      const token = await invitedToken();
      const [pending] = await query<{ id: string }>(
        "SELECT id FROM claim_invitations WHERE status = 'pending'",
      );
      assert.equal(outcome(await revoke("mikko", pending?.id)), "404 not_found");
      assert.equal((await revoke(by, pending?.id)).status, 204);
      assert.equal(outcome(await revoke(by, pending?.id)), "409 invitation_not_pending");
      const child = await newIdentity(invited);
      assert.equal(outcome(await redeem(child, token)), "409 invitation_revoked");
    }
    assert.equal(outcome(await revoke("sanna", id("4999"))), "404 not_found");
    const overdue = await invite();
    clock.set(new Date(+START + 15 * DAY));
    assert.equal(outcome(await revoke("sanna", overdue.body["id"])), "409 invitation_not_pending");
  });

  describe("Q138: an invitation ends with the inviter's right to invite", () => {
    const cases: [string, Name, () => Promise<unknown>][] = [
      ["the guardian link ended", "sanna", endLinks],
      ["the child turned 18", "sanna", () => born("2008-11-22")],
      ["the guardian's account was disabled", "sanna", () => disable("sanna")],
      ["the Administrator lost the role", "kaisa", () => loseRole("kaisa")],
      ["the Administrator's account was disabled", "kaisa", () => disable("kaisa")],
    ];
    for (const [why, by, change] of cases) {
      it(why, async () => {
        const token = await invitedToken(by);
        const child = await newIdentity(invited);
        assert.equal((await preview(token)).status, 200);
        const before = await counts();
        // Between the router's checks and the transaction, on another connection.
        const answer = await redeem(child, token, api(changedBefore(change)));
        assert.equal(outcome(answer), "409 invitation_revoked");
        assert.equal(outcome(await preview(token)), "409 invitation_revoked");
        assert.deepEqual(await counts(), before);
        assert.deepEqual(await eetuAccounts(), []);
      });
    }

    for (const [why, by, change] of cases) {
      it(`${why} after the transaction's snapshot`, async () => {
        const token = await invitedToken(by);
        const child = await newIdentity(invited);
        const before = await counts();
        const race = changedAfterSnapshot(change);
        const answer = await redeem(child, token, api(race.runner));
        assert.ok(race.changed());
        assert.equal(outcome(answer), "409 invitation_revoked");
        assert.deepEqual(await counts(), before);
        assert.deepEqual(await statuses(), ["pending"]);
      });
    }

    // PostgreSQL makes the later change wait. DSQL has no locks: the first to commit wins, and the
    // redemption runs again without the right.
    it(`the end of the link ${onDsql ? "goes before" : "waits for"} a redemption that has begun`, async () => {
      const token = await invitedToken();
      const child = await newIdentity(invited);
      let ended = false;
      let ending: Promise<unknown> | undefined;
      const runner = runnerWith(async (text) => {
        if (ending || !text.includes("INSERT INTO accounts")) return;
        ending = endLinks().then(() => (ended = true));
        if (onDsql) await ending;
        else await setTimeout(100);
        assert.equal(ended, onDsql);
      });
      assert.equal(
        outcome(await redeem(child, token, api(runner))),
        onDsql ? "409 invitation_revoked" : "201 ok",
      );
      assert.ok(ending);
      await ending;
    });

    it("the day before the 18th birthday it still works", async () => {
      const token = await invitedToken();
      await born("2008-11-23");
      assert.equal((await preview(token)).status, 200);
      clock.set(new Date("2026-11-23T00:00:00+02:00"));
      assert.equal(outcome(await preview(token)), "409 invitation_revoked");
    });
  });

  describe("redeeming", () => {
    it("the account gets the address that the redeemer verified, not the invited one", async () => {
      const token = await invitedToken();
      assert.equal(outcome(await redeem(await newIdentity(home), token)), "201 ok");
      assert.deepEqual(
        (await eetuAccounts()).map(({ email }) => email),
        [home],
      );
    });

    it("a signed-in guardian can't use the link, and it still works", async () => {
      const token = await invitedToken();
      assert.equal(outcome(await redeem(await signedIn("sanna"), token)), "409 account_exists");
      assert.equal(
        outcome(await post("/accounts", { claimInvitationToken: token })),
        "401 unauthenticated",
      );
      assert.equal((await preview(token)).status, 200);
    });

    it("an unknown or malformed token creates nothing and keeps the identity", async () => {
      const child = await newIdentity(invited);
      const before = await counts();
      const unknown = "A".repeat(43);
      assert.equal(outcome(await redeem(child, unknown)), "404 not_found");
      assert.equal(outcome(await preview(unknown)), "404 not_found");
      for (const wrong of ["", "x".repeat(201), 5, null])
        for (const path of ["/accounts", "/claim-invitations/preview"])
          assert.equal(
            outcome(await post(path, { claimInvitationToken: wrong }, { token: child })),
            "422 validation_failed",
          );
      const both = { claimInvitationToken: unknown, firstName: "Eetu" };
      assert.equal(outcome(await post("/accounts", both, { token: child })), "422 unknown_field");
      assert.deepEqual(await counts(), before);
      const token = await invitedToken();
      assert.equal(outcome(await redeem(child, token)), "201 ok");
    });

    it("BR-ID-012: without the token a child under 13 is still refused", async () => {
      const token = await invitedToken();
      const profile = {
        firstName: "Eetu",
        lastName: "Lehtinen",
        dateOfBirth: "2017-03-14",
        gender: "man",
      };
      const refused = await post("/accounts", profile, { token: await newIdentity(invited) });
      assert.equal(outcome(refused), "422 under_13_needs_guardian");
      assert.equal((await preview(token)).status, 200);
    });

    it("the address was taken after the redeemer signed in", async () => {
      const token = await invitedToken();
      const child = await newIdentity(invited);
      const taken = async () => {
        await query("INSERT INTO local_identities (id, email) VALUES ($1, $2)", [
          id("4993"),
          "Eetu.Lehtinen@example.com",
        ]);
        await query("UPDATE accounts SET local_subject = $1 WHERE id = $2", [
          id("4993"),
          account("mikko"),
        ]);
      };
      const answer = await redeem(child, token, api(changedBefore(taken)));
      assert.equal(outcome(answer), "409 email_in_use");
      assert.deepEqual(await eetuAccounts(), []);
      // Another address still works.
      assert.equal(outcome(await redeem(await newIdentity(home), token)), "201 ok");
    });

    it("the invited address was taken by another sign-up", async () => {
      const token = await invitedToken();
      const child = await newIdentity(invited);
      const lauri = {
        firstName: "Lauri",
        lastName: "Peltonen",
        dateOfBirth: "2000-01-15",
        gender: "man",
      };
      const signUp = async () => {
        assert.equal((await post("/accounts", lauri, { token: child })).status, 201);
      };
      const answer = await redeem(child, token, api(changedBefore(signUp)));
      assert.equal(outcome(answer), "409 account_exists");
      assert.deepEqual(await eetuAccounts(), []);
      assert.equal((await preview(token)).status, 200);
    });

    it("the person got an account in another way", async () => {
      const token = await invitedToken();
      const other = () =>
        query(
          `INSERT INTO accounts (id, person_id, local_subject, status)
           VALUES ($1, $2, $1, 'active')`,
          [id("4995"), eetu],
        );
      const answer = await redeem(await newIdentity(invited), token, api(changedBefore(other)));
      assert.equal(outcome(answer), "409 person_has_account");
      assert.deepEqual(await statuses(), ["pending"]);
    });
  });

  describe("at the same time, on separate connections", () => {
    it("two redemptions give one account", async () => {
      const token = await invitedToken();
      const [first, second] = [await newIdentity(invited), await newIdentity(home)];
      const race = meetingAt(/SELECT id FROM persons/);
      const answers = await Promise.all([
        redeem(first, token, api(race.runner)),
        redeem(second, token, api(race.runner)),
      ]);
      assert.ok(race.met());
      assert.deepEqual(answers.map(outcome).sort(), ["201 ok", "409 invitation_used"]);
      assert.equal((await eetuAccounts()).length, 1);
      assert.equal((await actions()).filter((name) => name.endsWith("_accepted")).length, 1);
    });

    it("one person's two requests with the same link give one account", async () => {
      const token = await invitedToken();
      const child = await newIdentity(invited);
      const race = meetingAt(/SELECT id FROM persons/);
      const app = api(race.runner);
      const answers = await Promise.all([redeem(child, token, app), redeem(child, token, app)]);
      assert.ok(race.met());
      assert.deepEqual(answers.map(outcome).sort(), ["201 ok", "409 invitation_used"]);
      assert.equal((await eetuAccounts()).length, 1);
    });

    it("a redemption and a revocation: only one of them happens", async () => {
      const token = await invitedToken();
      const [pending] = await query<{ id: string }>("SELECT id FROM claim_invitations");
      const child = await newIdentity(invited);
      const guardian = await signedIn("sanna");
      const race = meetingAt(/UPDATE claim_invitations|SELECT id FROM persons/);
      const app = api(race.runner);
      const [redeemed, revoked] = await Promise.all([
        redeem(child, token, app),
        post(`/claim-invitations/${String(pending?.id)}/revoke`, undefined, {
          token: guardian,
          app,
        }),
      ]);
      assert.ok(race.met());
      const accounts = (await eetuAccounts()).length;
      assert.deepEqual(
        [outcome(redeemed), outcome(revoked), accounts, await statuses()],
        accounts
          ? ["201 ok", "409 invitation_not_pending", 1, ["accepted"]]
          : ["409 invitation_revoked", "204 ok", 0, ["revoked"]],
      );
    });

    it("two invitations leave one that works", async () => {
      const race = meetingAt(/FROM accounts WHERE person_id/);
      const app = api(race.runner);
      const answers = await Promise.all([
        invite("sanna", invited, { app }),
        invite("kaisa", home, { app }),
      ]);
      assert.ok(race.met());
      assert.deepEqual(answers.map(outcome), ["201 ok", "201 ok"]);
      assert.deepEqual(await statuses().then((all) => all.sort()), ["pending", "revoked"]);
    });
  });
});
