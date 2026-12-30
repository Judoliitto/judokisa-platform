// The command for the first Administrator against real PostgreSQL (features/admin.md BR-ADM-012,
// BR-ADM-010).
import assert from "node:assert/strict";
import { join } from "node:path";
import { PassThrough } from "node:stream";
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
import { onDsql, throwAwayDatabase } from "@judokisa/db/testing";
import {
  askHidden,
  makeFirstAdministrator,
  runFirstAdministratorCli,
} from "../../src/users/first-administrator.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const now = new Date("2026-11-22T10:00:00Z");
const clock = testClock(now);

const id = (n: number) => `0193a5c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const kaisa = { account: id(4108), email: "kaisa.nieminen@example.com" };
const leena = { account: id(4106), email: "leena.virtanen@example.com" };
const changed = ["accounts", "federation_roles"];

const query = async (sql: string, values: unknown[] = []) =>
  (await db.pool().query<Record<string, unknown>>(sql, values)).rows;
const administrators = () =>
  query(
    `SELECT account_id AS account, granted_by_account_id AS by, created_at IS NOT NULL AS dated
       FROM federation_roles WHERE role = 'administrator' ORDER BY account_id`,
  );
const audits = () =>
  query(
    `SELECT actor_account_id AS actor, via, action, entity_type AS type, entity_id AS id,
            before::json AS before, after::json AS after
       FROM audit_entries ORDER BY id`,
  );
const everything = async () => [await administrators(), await audits()];

/** Runs the command, answering its question with the email. */
async function command(email: string, args: string[] = [], database = db.env()) {
  const lines: string[] = [];
  const code = await runFirstAdministratorCli({
    args,
    env: { JUDOKISA_ENV: "local", JUDOKISA_CLOCK: now.toISOString(), ...database },
    ask: (question) => {
      lines.push(question);
      return Promise.resolve(email);
    },
    print: (line) => lines.push(line),
  });
  const text = lines.join("\n");
  if (email !== "") assert.ok(!text.toLowerCase().includes(email.trim().toLowerCase()));
  return { code, text };
}

async function assertRefused(email: string, expected: RegExp) {
  const earlier = await everything();
  const { code, text } = await command(email);
  assert.equal(code, 1);
  assert.match(text, expected);
  assert.deepEqual(await everything(), earlier);
}

const made = (account: string) => ({ account, by: null, dated: true });
const entry = (account: string) => ({
  actor: null,
  via: "command:first-administrator",
  action: "federation_role_granted",
  type: "account",
  id: account,
  before: null,
  after: { role: "administrator" },
});

describe("the command for the first Administrator", () => {
  before(async () => {
    const transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    await snapshotTables(db.pool(), changed);
  });
  // The seed has Kaisa as Administrator. An environment before this command has none.
  beforeEach(async () => {
    await query("DELETE FROM federation_roles WHERE role = 'administrator'");
  });
  afterEach(async () => {
    await restoreTables(db.pool(), changed);
    await query("DELETE FROM audit_entries");
  });

  it("AC-ADM-015: makes the first Administrator once, without printing the email", async () => {
    // As somebody may type it: the address is found as sign-in saves it.
    const first = await command(" Kaisa.Nieminen@Example.com ");
    assert.equal(first.code, 0);
    assert.ok(first.text.includes(kaisa.account));
    assert.deepEqual(await administrators(), [made(kaisa.account)]);
    assert.deepEqual(await audits(), [entry(kaisa.account)]);

    await assertRefused(kaisa.email, /active Administrator already/);
    await assertRefused(leena.email, /active Administrator already/);
  });

  it("BR-ADM-012: only an active account that signs in with the email", async () => {
    await assertRefused("nobody@example.com", /No active account/);
    for (const status of ["deactivated", "blacklisted"]) {
      await query("UPDATE accounts SET status = $2 WHERE id = $1", [kaisa.account, status]);
      await assertRefused(kaisa.email, /No active account/);
    }
  });

  it("BR-ADM-010: an Administrator who is shut out doesn't count", async () => {
    assert.equal((await command(kaisa.email)).code, 0);
    await query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [kaisa.account]);
    assert.equal((await command(leena.email)).code, 0);
    assert.deepEqual(await administrators(), [made(leena.account), made(kaisa.account)]);
  });

  for (const second of [kaisa, leena]) {
    const whose = second === kaisa ? "the same account" : "two accounts";
    it(`AC-ADM-015: of two runs at once for ${whose}, only one succeeds`, async () => {
      // Both transactions take their snapshot, on separate connections, before either writes.
      const retries: RetryInfo[] = [];
      const runner = createTransactionRunner(db.pool(), { onRetry: (info) => retries.push(info) });
      const ready = Promise.withResolvers<undefined>();
      let started = 0;
      const racing: TransactionRunner = {
        write: (name, change) =>
          runner.write(name, async (tx) => {
            if (started < 2) {
              await tx.query("SELECT 1 FROM accounts LIMIT 1");
              if (++started === 2) ready.resolve(undefined);
              await ready.promise;
            }
            return change(tx);
          }),
      };
      const results = await Promise.all(
        [kaisa, second].map(({ email }) =>
          makeFirstAdministrator({ clock, transactions: racing }, email),
        ),
      );
      assert.deepEqual(results.map(({ outcome }) => outcome).sort(), [
        "administrator_exists",
        "made",
      ]);
      assert.deepEqual(
        retries.map(({ code }) => code),
        ["40001"],
        "the second one decided again",
      );
      assert.equal((await administrators()).length, 1);
      assert.equal((await audits()).length, 1);
    });
  }

  it("BR-ADM-012: the email isn't taken from the command line or repeated", async () => {
    const earlier = await everything();
    const given = await command("", [kaisa.email]);
    assert.equal(given.code, 2);
    assert.ok(!given.text.includes(kaisa.email));
    assert.equal((await command("")).code, 2);
    assert.deepEqual(await everything(), earlier);
  });

  it("BR-ADM-012: a failure doesn't repeat the email", { skip: onDsql }, async () => {
    const url = new URL(db.env()["DATABASE_URL"] ?? "");
    url.pathname = "/judokisa_no_such_database";
    const { code, text } = await command(kaisa.email, [], { DATABASE_URL: url.href });
    assert.equal(code, 1);
    assert.match(text, /The command failed: error 3D000/);
  });

  for (const isTTY of [true, false]) {
    it(`BR-ADM-012: what is typed isn't shown ${isTTY ? "at a terminal" : "from a pipe"}`, async () => {
      let raw = false;
      const input = Object.assign(new PassThrough(), {
        isTTY,
        setRawMode: (on: boolean) => (raw = on),
      });
      const output = new PassThrough();
      let shown = "";
      output.on("data", (chunk: Buffer) => (shown += chunk.toString()));
      // The terminal stops echoing before the question invites an answer.
      output.once("data", () => {
        assert.equal(raw, isTTY);
      });
      const answer = askHidden("Email: ", input, output);
      input.write(`${kaisa.email}\r\n`);
      assert.equal(await answer, kaisa.email);
      assert.equal(shown, "Email: \n");
    });
  }
});
