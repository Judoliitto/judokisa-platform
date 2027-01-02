// A stored role that permissions.yaml doesn't have: a dropped role stays in the database until it
// is reset. It gives no rights, and it fails no request of its holder or about them.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { components } from "../../../../packages/api-client/src/schema.ts";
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
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const id = (n: number) => `0193a5c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const KAISA = id(4108);
/** Has no role of any kind in the sample data. */
const AINO = { person: id(4004), account: id(4104) };
const ESPOO = id(205); // A draft: only its staff and the federation see it.

// Dropped roles, a name that every object has, and roles of the other kind in the wrong table.
const FEDERATION = ["coordinator", "content_editor", "constructor", "competition_manager"];
const COMPETITION = ["retired_operator", "toString", "administrator"];

type Me = { roles: string[] };
let transactions: TransactionRunner;
let identity: LocalIdentity;
let aino: string;
let kaisa: string;

const query = (sql: string, values: unknown[]) => db.pool().query(sql, values);

function send(
  token: string | null,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const app = createApp({
    routes,
    services: { ...testIntegrations(clock), db: db.pool(), clock, identity, transactions },
    logSink: () => undefined,
  });
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function read<T>(token: string, path: string): Promise<T> {
  const response = await send(token, "GET", path);
  assert.equal(response.status, 200, path);
  return (await response.json()) as T;
}

describe("stored roles that the matrix doesn't have", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    for (const role of FEDERATION) {
      await query("INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, $3)", [
        randomUUID(),
        AINO.account,
        role,
      ]);
    }
    for (const role of COMPETITION) {
      await query(
        "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, $4)",
        [randomUUID(), AINO.account, ESPOO, role],
      );
    }
    const signedIn = await send(null, "POST", "/auth/local", { accountId: AINO.account });
    assert.equal(signedIn.status, 200);
    aino = ((await signedIn.json()) as { accessToken: string }).accessToken;
    kaisa = (await identity.signInAccount(KAISA)).accessToken;
  });
  after(async () => {
    await query("DELETE FROM federation_roles WHERE account_id = $1", [AINO.account]);
    await query("DELETE FROM competition_staff WHERE account_id = $1", [AINO.account]);
  });

  it("AC-AUTH-007: their holder signs in and reads /me, without the roles", async () => {
    assert.deepEqual((await read<Me>(aino, "/me")).roles, []);
  });

  it("AC-AUTH-007: they give no rights", async () => {
    const draft = {
      name: "Espoon Syysjudo 2027",
      level: "Muu",
      startsOn: "2027-10-02",
      endsOn: "2027-10-02",
    };
    const key = { "idempotency-key": randomUUID() };
    assert.equal((await send(aino, "POST", "/competitions", draft, key)).status, 403);
    assert.equal((await send(aino, "GET", `/manage/competitions/${ESPOO}`)).status, 404);
    assert.equal((await send(aino, "GET", "/admin/tasks")).status, 403);
    assert.equal((await send(aino, "POST", "/users/search", { q: "lehtinen" })).status, 403);
  });

  it("AC-AUTH-007: their holder still saves their own details", async () => {
    const { version } = await read<{ version: string }>(aino, `/persons/${AINO.person}`);
    const saved = await send(
      aino,
      "PATCH",
      `/persons/${AINO.person}`,
      { phone: "040 000 0004" },
      { "if-match": version },
    );
    assert.equal(saved.status, 200);
  });

  it("AC-ADM-002: the search doesn't return them, nor searches by them", async () => {
    const response = await send(kaisa, "POST", "/users/search", { q: "aino koskinen" });
    assert.equal(response.status, 200);
    const { items } = (await response.json()) as components["schemas"]["UserSearchList"];
    assert.deepEqual(
      items.map(({ name, federationRoles }) => [name, federationRoles]),
      [["Aino Koskinen", []]],
    );
    for (const role of FEDERATION)
      assert.equal((await send(kaisa, "POST", "/users/search", { role })).status, 422, role);
  });

  it("AC-ADM-031: the person's page doesn't return them, and they can't be given", async () => {
    const page = await read<components["schemas"]["UserPage"]>(kaisa, `/users/${AINO.person}`);
    assert.deepEqual(page.federationRoles, []);
    assert.deepEqual(page.competitionRoles, []);
    const grant = `/accounts/${AINO.account}/federation-roles`;
    for (const role of FEDERATION)
      assert.equal((await send(kaisa, "POST", grant, { role })).status, 422, role);
  });
});
