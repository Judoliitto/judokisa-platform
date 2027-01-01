// searchUsers (features/admin.md BR-ADM-001 to BR-ADM-003): AC-ADM-001 to AC-ADM-003.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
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
import { PAGE_SIZE, type UserSearchResult } from "../../src/users/search.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const account = (n: number) => `0193a5c0-0000-7000-8000-00000000${String(n)}`;
const PETRI = account(4107);
const KAISA = account(4108);
const ANTTI = account(4109);
const VILLE = account(4111);
let identity: LocalIdentity;
let transactions: TransactionRunner;
const logLines: string[] = [];

interface Page {
  items: UserSearchResult[];
  nextCursor: string | null;
}

async function as(accountId: string) {
  const { accessToken } = await identity.signInAccount(accountId);
  const api = createApp({
    routes,
    services: { ...testIntegrations(clock), clock, identity, db: db.pool(), transactions },
    logSink: (line) => logLines.push(line),
  });
  return (body: unknown) =>
    api.request("/api/v1/users/search", {
      method: "POST",
      headers: { authorization: "Bearer " + accessToken, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
}

async function found(body: unknown): Promise<Page> {
  const response = await (await as(KAISA))(body);
  assert.equal(response.status, 200);
  return (await response.json()) as Page;
}

const names = (page: Page) => page.items.map((item) => item.name);

describe("searching users", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
  });

  it("AC-ADM-001: finding people with and without a login", async () => {
    const page = await found({ q: "lehtinen" });
    assert.deepEqual(names(page), ["Eetu Lehtinen", "Iida Lehtinen", "Sanna Lehtinen"]);
    assert.equal(page.nextCursor, null);
    const [eetu, iida, sanna] = page.items;
    assert.ok(eetu && iida && sanna);
    assert.deepEqual(eetu, {
      personId: eetu.personId,
      name: "Eetu Lehtinen",
      birthYear: 2017,
      clubName: "Vantaan Jukara",
      loginStatus: "none",
      federationRoles: [],
    });
    assert.deepEqual([iida.loginStatus, iida.birthYear], ["active", 2012]);
    assert.deepEqual([sanna.loginStatus, sanna.birthYear], ["active", 1985]);
    const text = JSON.stringify(page);
    assert.ok(!text.includes("@"));
    assert.ok(!/\d{4}-\d{2}-\d{2}|040 /.test(text));

    const byEmail = await found({ q: "Sanna.Lehtinen@example.com" });
    assert.deepEqual(names(byEmail), ["Sanna Lehtinen"]);
    assert.deepEqual(names(await found({ q: "sanna.lehtinen@example" })), []);
  });

  it("BR-ADM-001: every word, ignoring case and accents, and the contact email of no login", async () => {
    assert.deepEqual(names(await found({ q: "  MAKELA jari " })), ["Jari Mäkelä"]);
    assert.deepEqual(names(await found({ q: "mäkelä".normalize("NFD") })), ["Jari Mäkelä"]);
    await db
      .pool()
      .query("UPDATE persons SET email = 'Koti@example.com' WHERE first_name = 'Eetu'");
    assert.deepEqual(names(await found({ q: "koti@example.com" })), ["Eetu Lehtinen"]);
  });

  it("BR-ADM-001: erased persons are left out", async () => {
    const pool = db.pool();
    await pool.query("UPDATE persons SET erased_at = $1 WHERE first_name = 'Iida'", [clock.now()]);
    assert.deepEqual(names(await found({ q: "lehtinen" })), ["Eetu Lehtinen", "Sanna Lehtinen"]);
    await pool.query("UPDATE persons SET erased_at = NULL WHERE first_name = 'Iida'");
  });

  it("AC-ADM-002: the register is not listed by default", async () => {
    const kaisa = await as(KAISA);
    for (const body of [
      {},
      { q: "" },
      { q: " a " },
      { hasLogin: false },
      { hasLogin: true },
      { accountStatus: "active" },
      { accountStatus: "active", hasLogin: true },
    ]) {
      const response = await kaisa(body);
      assert.equal(response.status, 422, JSON.stringify(body));
      assert.ok(!(await response.text()).includes("items"));
    }
    const coordinators = await found({ role: "coordinator" });
    assert.deepEqual(names(coordinators), ["Petri Honkanen"]);
    assert.deepEqual(coordinators.items[0]?.federationRoles, ["coordinator"]);
  });

  it("BR-ADM-002: a shut-out status searches alone, and the filters narrow each other", async () => {
    const pool = db.pool();
    await pool.query("UPDATE accounts SET status = 'blacklisted' WHERE id = $1", [PETRI]);
    for (const body of [
      { accountStatus: "blacklisted" },
      { role: "coordinator", hasLogin: true },
    ]) {
      const page = await found(body);
      assert.deepEqual(names(page), ["Petri Honkanen"]);
      assert.equal(page.items[0]?.loginStatus, "blacklisted");
    }
    assert.deepEqual(names(await found({ accountStatus: "deactivated" })), []);
    assert.deepEqual(names(await found({ role: "coordinator", q: "kaisa" })), []);
    assert.deepEqual(names(await found({ role: "coordinator", hasLogin: false })), []);
    assert.deepEqual(names(await found({ q: "lehtinen", hasLogin: false })), ["Eetu Lehtinen"]);
    await pool.query("UPDATE accounts SET status = 'active' WHERE id = $1", [PETRI]);
  });

  it("refuses values it does not know", async () => {
    const kaisa = await as(KAISA);
    for (const body of [
      { q: 42 },
      { q: "le\0" },
      { q: "a".repeat(201) },
      { role: "competition_manager" },
      { accountStatus: "none" },
      { q: "lehtinen", hasLogin: "yes" },
      { q: "lehtinen", limit: 5 },
      { q: "lehtinen", cursor: 7 },
    ]) {
      assert.equal((await kaisa(body)).status, 422, JSON.stringify(body));
    }
    assert.equal((await kaisa({ q: "lehtinen", cursor: "nonsense" })).status, 400);
  });

  it("answers 400 to a cursor whose person ID was made by hand", async () => {
    const { nextCursor } = await found({ q: "en" });
    assert.ok(nextCursor !== null);
    const decoded = Buffer.from(nextCursor, "base64url").toString("utf8");
    const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}/;
    assert.match(decoded, uuid);
    for (const id of ["not-an-id", ""]) {
      const cursor = Buffer.from(decoded.replace(uuid, id)).toString("base64url");
      assert.equal((await (await as(KAISA))({ q: "en", cursor })).status, 400, id);
    }
  });

  it("pages with a cursor that carries no search text or name", async () => {
    const q = "en";
    const seen: UserSearchResult[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: Page = await found({ q, ...(cursor === null ? {} : { cursor }) });
      assert.ok(page.items.length <= PAGE_SIZE);
      seen.push(...page.items);
      cursor = page.nextCursor;
      pages++;
      if (cursor !== null) {
        const decoded = Buffer.from(cursor, "base64url").toString("utf8");
        for (const item of page.items) {
          for (const word of item.name.split(" ")) assert.ok(!decoded.includes(word), word);
        }
        assert.ok(!decoded.includes(`"${q}"`));
        // The cursor belongs to one search.
        assert.equal((await (await as(KAISA))({ q: "an", cursor })).status, 400);
      }
    } while (cursor !== null);
    assert.ok(pages > 1);
    const { rows } = await db
      .pool()
      .query<{ count: number }>(
        "SELECT count(*)::integer AS count FROM persons WHERE erased_at IS NULL AND strpos(lower(first_name || ' ' || last_name), $1) > 0",
        [q],
      );
    assert.equal(seen.length, rows[0]?.count);
    assert.equal(new Set(seen.map((item) => item.personId)).size, seen.length);
  });

  it("AC-ADM-003: only Administrators search, and the text is never logged", async () => {
    logLines.length = 0;
    for (const id of [PETRI, ANTTI, VILLE]) {
      const response = await (await as(id))({ q: "Lehtinen" });
      assert.equal(response.status, 403);
      assert.ok(!(await response.text()).includes("Lehtinen"));
    }
    await found({ q: "Lehtinen" });
    await found({ q: "sanna.lehtinen@example.com" });
    for (const value of ["lehtinen", "sanna", "example"]) {
      assert.ok(!logLines.some((line) => line.toLowerCase().includes(value)), value);
    }
  });
});
