import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { afterEach, before, describe, it } from "node:test";
import type { components } from "../../../../packages/api-client/src/schema.ts";
import type { AccountPrincipal } from "@judokisa/authz";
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
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";
import { changeAccountStatus } from "../../src/users/account-status.ts";
import type { AdministerDeps, AdministerResult } from "../../src/users/administer-account.ts";
import { grantFederationRole, removeFederationRole } from "../../src/users/federation-roles.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

// Federation roles and account status, slice 9a (features/admin.md BR-ADM-008 to BR-ADM-013).
const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const start = new Date("2026-11-22T10:00:00Z");
const clock = testClock(start);

const id = (n: number) => `0193a5c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const people = {
  sanna: 4000,
  iida: 4002,
  jari: 4005,
  leena: 4006,
  petri: 4007,
  kaisa: 4008,
  antti: 4009,
  heidi: 4010,
  ville: 4011,
} as const;
type Name = keyof typeof people;
const account = (name: Name) => id(people[name] + 100);
const unknownAccount = id(9999);
/** No sample person has done anything like this; only the word is looked for in logs. */
const reason = "Keksitty esimerkkisyy";

type Account = components["schemas"]["AdministeredAccount"];
type Role = components["schemas"]["FederationRole"];

const changed = ["accounts", "federation_roles", "sessions"];
let transactions: TransactionRunner;
let identity: LocalIdentity;
let logs: string[] = [];

const query = async (sql: string, values: unknown[] = []) =>
  (await db.pool().query<Record<string, unknown>>(sql, values)).rows;
const roleRows = (name: Name) =>
  query(
    `SELECT role, granted_by_account_id AS by, created_at AS at FROM federation_roles
      WHERE account_id = $1 ORDER BY role`,
    [account(name)],
  );
const accountRow = async (name: Name) =>
  (
    await query(
      `SELECT status, blacklisted_at AS "blacklistedAt", blacklist_reason AS reason,
              deactivated_at AS "deactivatedAt", last_sign_in_at AS "lastSignInAt"
         FROM accounts WHERE id = $1`,
      [account(name)],
    )
  )[0];
/** In the order of their times: entries of the same moment have no order. */
const audits = () =>
  query(
    `SELECT actor_account_id AS actor, via, action, entity_type AS type, entity_id AS id,
            before::json AS before, after::json AS after
       FROM audit_entries ORDER BY occurred_at, audit_entries.id`,
  );
const everything = async () => [
  await query("SELECT * FROM accounts ORDER BY id"),
  await query("SELECT * FROM federation_roles ORDER BY id"),
  await query("SELECT * FROM sessions ORDER BY id"),
  await audits(),
];
const makeAdministrator = (name: Name) =>
  query("INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')", [
    id(4690 + (people[name] % 10)),
    account(name),
  ]);
const activeAdministrators = async () =>
  (
    await query(
      `SELECT a.id FROM accounts a JOIN federation_roles f ON f.account_id = a.id
        WHERE f.role = 'administrator' AND a.status = 'active' ORDER BY a.id`,
    )
  ).map((row) => row["id"]);

async function send(
  token: string | null,
  method: string,
  path: string,
  { body, headers }: { body?: unknown; headers?: Record<string, string> } = {},
) {
  const app = createApp({
    routes,
    services: { ...testIntegrations(clock), db: db.pool(), clock, identity, transactions },
    logSink: (line) => logs.push(line),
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
const signIn = async (name: Name) => (await identity.signInAccount(account(name))).accessToken;

const operations = {
  grant: (target: string, role: string) =>
    [`/accounts/${target}/federation-roles`, { role }] as const,
  remove: (target: string, role: string) =>
    [`/accounts/${target}/federation-roles/${role}/remove`, undefined] as const,
  deactivate: (target: string) => [`/accounts/${target}/deactivate`, undefined] as const,
  blacklist: (target: string) => [`/accounts/${target}/blacklist`, { reason }] as const,
  reactivate: (target: string) => [`/accounts/${target}/reactivate`, undefined] as const,
};
const post = (token: string | null, [path, body]: readonly [string, unknown]) =>
  send(token, "POST", path, { body });

async function done(response: Response): Promise<Account> {
  assert.equal(response.status, 200);
  const answer = (await response.json()) as Account;
  assert.deepEqual(Object.keys(answer).sort(), ["accountId", "federationRoles", "status"]);
  return answer;
}
async function problemOf(response: Response) {
  const body = (await response.json()) as { code: string; errors?: unknown };
  return [response.status, body.code, ...(body.errors ? [body.errors] : [])];
}
/** Refused, and nothing is changed or audited. */
async function assertRefused(expected: unknown[], request: () => Promise<Response>) {
  const earlier = await everything();
  assert.deepEqual(await problemOf(await request()), expected);
  assert.deepEqual(await everything(), earlier);
}
const createCompetition = (token: string) =>
  send(token, "POST", "/competitions", {
    body: {
      name: "Vantaan Kesäjudo 2027",
      level: "Muu",
      startsOn: "2027-06-05",
      endsOn: "2027-06-05",
    },
    headers: { "idempotency-key": randomUUID() },
  });

describe("federation roles and account status", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    // Scenarios add a second Administrator explicitly to exercise the last-Administrator rule.
    await query("DELETE FROM federation_roles WHERE role = 'administrator' AND account_id <> $1", [
      account("kaisa"),
    ]);
    await snapshotTables(db.pool(), changed);
  });
  afterEach(async () => {
    await restoreTables(db.pool(), changed);
    await query("DELETE FROM audit_entries");
    clock.set(start);
    logs = [];
  });

  it("AC-ADM-003: only Administrators, and an unknown ID answers the same", async () => {
    for (const name of ["petri", "antti", "ville"] as const) {
      const token = await signIn(name);
      for (const target of [account("jari"), unknownAccount, "x"]) {
        for (const request of [
          operations.grant(target, "commission"),
          operations.remove(target, "commission"),
          operations.deactivate(target),
          operations.blacklist(target),
          operations.reactivate(target),
        ])
          await assertRefused([403, "forbidden"], () => post(token, request));
      }
    }
    await assertRefused([401, "unauthenticated"], () =>
      post(null, operations.deactivate(account("jari"))),
    );
  });

  it("AC-ADM-008: a role works from the next request, and stops at the next one", async () => {
    const [kaisa, jari] = [await signIn("kaisa"), await signIn("jari")];
    assert.equal((await createCompetition(jari)).status, 403);

    const granted = await done(await post(kaisa, operations.grant(account("jari"), "commission")));
    assert.deepEqual(granted, {
      accountId: account("jari"),
      status: "active",
      federationRoles: ["commission"],
    });
    assert.deepEqual(await roleRows("jari"), [
      { role: "commission", by: account("kaisa"), at: start },
    ]);
    assert.equal((await createCompetition(jari)).status, 201);
    // Creating it made him its Competition Manager, who may create more (BR-CMP-006).
    await query("DELETE FROM competition_staff WHERE account_id = $1", [account("jari")]);

    // Held already: nothing changes, and nothing is recorded again.
    const earlier = await everything();
    await done(await post(kaisa, operations.grant(account("jari"), "commission")));
    assert.deepEqual(await everything(), earlier);
    assert.equal(
      logs.filter((line) => line.includes("federation_role.granted")).length,
      1,
      "logged only when something changed",
    );

    clock.advance(1000);
    const removed = await done(await post(kaisa, operations.remove(account("jari"), "commission")));
    assert.deepEqual(removed.federationRoles, []);
    assert.equal((await createCompetition(jari)).status, 403);
    await done(await post(kaisa, operations.remove(account("jari"), "commission")));

    const entry = {
      actor: account("kaisa"),
      via: "administrator",
      type: "account",
      id: account("jari"),
    };
    assert.deepEqual(
      (await audits()).filter(({ type }) => type === "account"),
      [
        {
          ...entry,
          action: "federation_role_granted",
          before: null,
          after: { role: "commission" },
        },
        {
          ...entry,
          action: "federation_role_removed",
          before: { role: "commission" },
          after: null,
        },
      ],
    );
  });

  it("AC-ADM-009: a 14-year-old can be an Administrator", async () => {
    const [kaisa, iida] = [await signIn("kaisa"), await signIn("iida")];
    const grant = operations.grant(account("jari"), "coordinator");
    assert.equal((await post(iida, grant)).status, 403);
    await done(await post(kaisa, operations.grant(account("iida"), "administrator")));
    await done(await post(iida, grant));
  });

  it("BR-ADM-009: only an active account gets a role, but any account can lose one", async () => {
    const kaisa = await signIn("kaisa");
    for (const shutOut of [operations.deactivate, operations.blacklist]) {
      await done(await post(kaisa, shutOut(account("antti"))));
      await assertRefused([409, "account_not_active"], () =>
        post(kaisa, operations.grant(account("antti"), "coordinator")),
      );
    }
    const removed = await done(
      await post(kaisa, operations.remove(account("antti"), "commission")),
    );
    assert.deepEqual(removed.federationRoles, []);
  });

  it("AC-ADM-010: Administrators can't shut themselves out, but another one can", async () => {
    await makeAdministrator("leena");
    const [kaisa, leena] = [await signIn("kaisa"), await signIn("leena")];
    const own = account("kaisa");
    // An upper-case ID is the same account.
    for (const target of [own, own.toUpperCase()]) {
      await assertRefused([409, "own_administrator_role"], () =>
        post(kaisa, operations.remove(target, "administrator")),
      );
      for (const shutOut of [operations.deactivate, operations.blacklist])
        await assertRefused([409, "own_account"], () => post(kaisa, shutOut(target)));
    }
    // Another role of their own is not protected.
    await done(await post(kaisa, operations.grant(own, "commission")));
    await done(await post(kaisa, operations.remove(own, "commission")));

    await done(await post(leena, operations.remove(own, "administrator")));
    assert.deepEqual(await activeAdministrators(), [account("leena")]);
    await assertRefused([403, "forbidden"], () => post(kaisa, operations.deactivate(own)));
  });

  const deactivated = { status: "deactivated" } as const;
  const acts = {
    "removes the role": (deps: AdministerDeps, by: AccountPrincipal, target: string) =>
      removeFederationRole(deps, by, target, "administrator"),
    deactivates: (deps: AdministerDeps, by: AccountPrincipal, target: string) =>
      changeAccountStatus(deps, by, target, deactivated),
    blacklists: (deps: AdministerDeps, by: AccountPrincipal, target: string) =>
      changeAccountStatus(deps, by, target, { status: "blacklisted", reason }),
  };
  const administrator = (name: Name): AccountPrincipal => ({
    kind: "account",
    accountId: account(name),
    personId: id(people[name]),
    age: 40,
    federationRoles: ["administrator"],
    competitionRoles: [],
    clubRoles: [],
    referee: false,
  });

  /** Both transactions take their snapshot, on separate connections, before either writes. */
  async function atOnce(changes: ((deps: AdministerDeps) => Promise<AdministerResult>)[]) {
    const retries: RetryInfo[] = [];
    const runner = createTransactionRunner(db.pool(), { onRetry: (info) => retries.push(info) });
    const ready = Promise.withResolvers<undefined>();
    let started = 0;
    const racing: TransactionRunner = {
      write: (name, change) =>
        runner.write(name, async (tx) => {
          if (started < changes.length) {
            await tx.query("SELECT 1 FROM accounts LIMIT 1");
            if (++started === changes.length) ready.resolve(undefined);
            await ready.promise;
          }
          return change(tx);
        }),
    };
    const results = await Promise.all(
      changes.map((change) => change({ clock, transactions: racing })),
    );
    return { results, retries };
  }

  for (const [first, kaisaActs] of Object.entries(acts)) {
    for (const [second, leenaActs] of Object.entries(acts)) {
      it(`AC-ADM-011: one Administrator is left when Kaisa ${first} and Leena ${second} at once`, async () => {
        await makeAdministrator("leena");
        const { results, retries } = await atOnce([
          (deps) => kaisaActs(deps, administrator("kaisa"), account("leena")),
          (deps) => leenaActs(deps, administrator("leena"), account("kaisa")),
        ]);
        assert.deepEqual(results.map(({ outcome }) => outcome).sort(), [
          "done",
          "last_administrator",
        ]);
        assert.deepEqual(
          retries.map(({ code }) => code),
          ["40001"],
          "the second one decided again",
        );
        assert.deepEqual(await activeAdministrators(), [
          account(results[0]?.outcome === "done" ? "kaisa" : "leena"),
        ]);
        assert.equal((await audits()).length, 1);
      });
    }
  }

  it("BR-ADM-010: an Administrator who is shut out doesn't count as one", async () => {
    await makeAdministrator("leena");
    const deps = { clock, transactions };
    await changeAccountStatus(deps, administrator("kaisa"), account("leena"), deactivated);
    // Leena's request was let in before she was shut out.
    const late = await removeFederationRole(
      deps,
      administrator("leena"),
      account("kaisa"),
      "administrator",
    );
    assert.deepEqual(late, { outcome: "last_administrator" });
    // Her role can be removed: she isn't an active Administrator.
    const removed = await removeFederationRole(
      deps,
      administrator("kaisa"),
      account("leena"),
      "administrator",
    );
    assert.equal(removed.outcome, "done");
    assert.deepEqual(await activeAdministrators(), [account("kaisa")]);
  });

  it("BR-ADM-008: a caller who has lost the right since the router's check changes nothing", async () => {
    await makeAdministrator("leena");
    const deps = { clock, transactions };
    const [jari, leena] = [account("jari"), administrator("leena")];
    await removeFederationRole(deps, administrator("kaisa"), leena.accountId, "administrator");
    const earlier = await everything();
    assert.deepEqual(await grantFederationRole(deps, leena, jari, "commission"), {
      outcome: "forbidden",
    });
    assert.deepEqual(await changeAccountStatus(deps, leena, jari, deactivated), {
      outcome: "forbidden",
    });
    assert.deepEqual(await everything(), earlier);

    await changeAccountStatus(deps, administrator("kaisa"), leena.accountId, deactivated);
    assert.deepEqual(await grantFederationRole(deps, leena, jari, "commission"), {
      outcome: "unauthenticated",
    });
  });

  it("BR-ADM-009: a role isn't given to an account that is shut out at the same moment", async () => {
    const { results } = await atOnce([
      (deps) => changeAccountStatus(deps, administrator("kaisa"), account("jari"), deactivated),
      (deps) => grantFederationRole(deps, administrator("kaisa"), account("jari"), "commission"),
    ]);
    assert.equal(results[0]?.outcome, "done");
    // The grant came first, or was refused.
    assert.equal((await roleRows("jari")).length, results[1]?.outcome === "done" ? 1 : 0);
    if (results[1]?.outcome !== "done")
      assert.deepEqual(results[1], { outcome: "account_not_active" });
  });

  it("AC-ADM-012: deactivating ends the sessions, and reactivating gives the roles back", async () => {
    const [kaisa, antti] = [await signIn("kaisa"), await signIn("antti")];
    assert.equal((await send(antti, "GET", "/me")).status, 200);

    const out = await done(await post(kaisa, operations.deactivate(account("antti"))));
    assert.deepEqual(out, {
      accountId: account("antti"),
      status: "deactivated",
      federationRoles: ["commission"],
    });
    assert.equal((await send(antti, "GET", "/me")).status, 401);
    const { deactivatedAt, blacklistedAt } = (await accountRow("antti")) ?? {};
    assert.deepEqual([deactivatedAt, blacklistedAt], [start, null]);
    const earlier = await everything();
    await done(await post(kaisa, operations.deactivate(account("antti"))));
    assert.deepEqual(await everything(), earlier, "again changes nothing");

    clock.advance(1000);
    const back = await done(await post(kaisa, operations.reactivate(account("antti"))));
    assert.equal(back.status, "active");
    assert.equal((await accountRow("antti"))?.["deactivatedAt"], null);
    assert.equal((await send(antti, "GET", "/me")).status, 401, "ended sessions stay ended");
    const me = (await (await send(await signIn("antti"), "GET", "/me")).json()) as {
      roles: Role[];
    };
    assert.ok(me.roles.includes("commission"));

    assert.deepEqual(
      (await audits()).map(({ actor, id: entity, action, before, after }) => [
        actor,
        entity,
        action,
        before,
        after,
      ]),
      [
        [
          account("kaisa"),
          account("antti"),
          "account_deactivated",
          { status: "active" },
          { status: "deactivated" },
        ],
        [
          account("kaisa"),
          account("antti"),
          "account_reactivated",
          { status: "deactivated" },
          { status: "active" },
        ],
      ],
    );
  });

  it("AC-ADM-013: blacklisting needs a reason, which only the account and the audit entry have", async () => {
    const kaisa = await signIn("kaisa");
    const jari = await signIn("jari");
    const path = `/accounts/${account("jari")}/blacklist`;
    const invalid = (code: string, params?: object) => [
      422,
      "validation_failed",
      [{ pointer: "/reason", code, ...(params ? { params } : {}) }],
    ];
    for (const [body, expected] of [
      [undefined, invalid("required")],
      [{}, invalid("required")],
      [{ reason: null }, invalid("required")],
      [{ reason: "  " }, invalid("required")],
      [{ reason: 1 }, invalid("invalid_value")],
      [{ reason: "a\0" }, invalid("invalid_value")],
      [{ reason: "a".repeat(1001) }, invalid("too_long", { max: 1000 })],
      [
        { reason, until: 1 },
        [422, "unknown_field", [{ pointer: "/until", code: "unknown_field" }]],
      ],
    ] as const)
      await assertRefused([...expected], () => send(kaisa, "POST", path, { body }));

    const out = await done(await send(kaisa, "POST", path, { body: { reason: ` ${reason} ` } }));
    assert.equal(out.status, "blacklisted");
    const row = await accountRow("jari");
    assert.deepEqual(
      [row?.["status"], row?.["blacklistedAt"], row?.["reason"], row?.["deactivatedAt"]],
      ["blacklisted", start, reason, null],
    );
    assert.equal((await send(jari, "GET", "/me")).status, 401);
    // Signing in is refused without saying why.
    const refused = await send(null, "POST", "/auth/local/email", {
      body: { email: "jari.makela@example.com" },
    });
    assert.deepEqual(await problemOf(refused), [401, "unauthenticated"]);

    // Another reason is a new blacklisting; the same one changes nothing.
    const earlier = await everything();
    await done(await post(kaisa, operations.blacklist(account("jari"))));
    assert.deepEqual(await everything(), earlier);
    clock.advance(1000);
    await done(await send(kaisa, "POST", path, { body: { reason: "Toinen syy" } }));
    assert.equal((await accountRow("jari"))?.["reason"], "Toinen syy");

    // The later choice replaces the earlier one, and the reason goes with it. Time passes, as the
    // audit entries are read in its order.
    clock.advance(1000);
    await done(await post(kaisa, operations.deactivate(account("jari"))));
    const replaced = await accountRow("jari");
    assert.deepEqual(
      [replaced?.["status"], replaced?.["blacklistedAt"], replaced?.["reason"]],
      ["deactivated", null, null],
    );
    clock.advance(1000);
    await done(await post(kaisa, operations.blacklist(account("jari"))));
    clock.advance(1000);
    await done(await post(kaisa, operations.reactivate(account("jari"))));
    const active = await accountRow("jari");
    assert.deepEqual(
      [
        active?.["status"],
        active?.["blacklistedAt"],
        active?.["reason"],
        active?.["deactivatedAt"],
      ],
      ["active", null, null, null],
    );
    const entries = (await audits()).map(({ action, before, after }) => [action, before, after]);
    const [blacklisted, other] = [
      { status: "blacklisted", blacklistReason: reason },
      { status: "blacklisted", blacklistReason: "Toinen syy" },
    ];
    assert.deepEqual(entries, [
      ["account_blacklisted", { status: "active" }, blacklisted],
      ["account_blacklisted", blacklisted, other],
      ["account_deactivated", other, { status: "deactivated" }],
      ["account_blacklisted", { status: "deactivated" }, blacklisted],
      ["account_reactivated", blacklisted, { status: "active" }],
    ]);
    assert.ok(logs.some((line) => line.includes("account.blacklisted")));
    assert.ok(!logs.some((line) => line.includes("Keksitty") || line.includes("Toinen")));
  });

  it("BR-PRV-008: no change without its audit entry", async () => {
    const earlier = await everything();
    const failing: TransactionRunner = {
      write: (name, change) =>
        transactions.write(name, (tx) =>
          change({
            query: (text, values) =>
              text.includes("audit_entries")
                ? Promise.reject(new Error("no audit"))
                : tx.query(text, values),
          }),
        ),
    };
    const deps = { clock, transactions: failing };
    const kaisa = administrator("kaisa");
    for (const change of [
      () => grantFederationRole(deps, kaisa, account("jari"), "commission"),
      () => removeFederationRole(deps, kaisa, account("antti"), "commission"),
      () => changeAccountStatus(deps, kaisa, account("jari"), { status: "blacklisted", reason }),
    ])
      await assert.rejects(change, /no audit/);
    assert.deepEqual(await everything(), earlier);
  });

  it("an unknown account or role is 404 and a bad role 422, for an Administrator", async () => {
    const kaisa = await signIn("kaisa");
    for (const request of [
      operations.grant(unknownAccount, "commission"),
      operations.remove(unknownAccount, "commission"),
      operations.remove(account("antti"), "competition_manager"),
      operations.deactivate(unknownAccount),
      operations.blacklist(unknownAccount),
      operations.reactivate("x"),
    ])
      await assertRefused([404, "not_found"], () => post(kaisa, request));
    await assertRefused(
      [422, "validation_failed", [{ pointer: "/role", code: "invalid_value" }]],
      () => post(kaisa, operations.grant(account("jari"), "competition_manager")),
    );
  });

  it("every sign-in saves its time, and a refused one or a refresh doesn't", async () => {
    const lastSignIn = async () => (await accountRow("jari"))?.["lastSignInAt"];
    assert.equal(await lastSignIn(), null);
    const { refreshToken } = await identity.signInAccount(account("jari"));
    assert.deepEqual(await lastSignIn(), start);
    clock.advance(60_000);
    await identity.refresh(refreshToken);
    assert.deepEqual(await lastSignIn(), start);
    await identity.signInEmail("jari.makela@example.com");
    const second = new Date(start.getTime() + 60_000);
    assert.deepEqual(await lastSignIn(), second);

    await post(await signIn("kaisa"), operations.deactivate(account("jari")));
    clock.advance(60_000);
    await assert.rejects(identity.signInAccount(account("jari")));
    assert.deepEqual(await lastSignIn(), second);
  });
});
