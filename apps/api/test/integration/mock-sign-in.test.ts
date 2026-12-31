// Mock sign-in as staging runs it: two instances of the API that get their key from Parameter Store
// (here a stand-in) and use the database with the rights of the API's own role.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  createTransactionRunner,
  migrate,
  prepareApiRole,
  readSeedSources,
  seed,
  systemClock,
} from "@judokisa/db";
import { onDsql, throwAwayDatabase } from "@judokisa/db/testing";
import { localIdentity } from "../../src/local-identity.ts";

const root = join(import.meta.dirname, "../../../..");
const main = fileURLToPath(new URL("../../src/main.ts", import.meta.url));
const PARAMETER = "/judokisa/staging/mock-sign-in-key";
const JARI = "jari.makela@example.com";

// The role is made with a password, which only PostgreSQL has.
describe("AC-DEV-009: mock sign-in on staging", { skip: onDsql }, () => {
  const role = `judokisa_test_sign_in_${String(process.pid)}`;
  const instances: ChildProcess[] = [];
  let parameterStore: Server;
  const addresses: string[] = [];
  const logs: string[] = [];
  // Before throwAwayDatabase, whose own clean-up closes the connections.
  after(async () => {
    await Promise.all(
      instances.map(
        (child) =>
          new Promise((resolve) => {
            child.once("exit", resolve);
            child.kill("SIGKILL");
          }),
      ),
    );
    parameterStore.close();
    await db.pool().query(`DROP OWNED BY ${role}`);
    await db.pool().query(`DROP ROLE ${role}`);
  });
  const db = throwAwayDatabase();
  const pem = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({
    type: "pkcs8",
    format: "pem",
  });

  /** Starts an instance, and resolves with its address once it answers. */
  function start(databaseUrl: string): Promise<string> {
    const child = spawn(process.execPath, [main], {
      env: {
        PATH: process.env["PATH"] ?? "",
        JUDOKISA_ENV: "staging",
        JUDOKISA_API_ACCESS: "open",
        JUDOKISA_MOCK_SIGN_IN: "on",
        JUDOKISA_MOCK_SIGN_IN_KEY: PARAMETER,
        DATABASE_URL: databaseUrl,
        // Any free port. The log tells which.
        PORT: String(20_000 + Math.floor(Math.random() * 20_000)),
        AWS_REGION: "eu-north-1",
        AWS_ACCESS_KEY_ID: "made-up",
        AWS_SECRET_ACCESS_KEY: "made-up",
        AWS_ENDPOINT_URL_SSM: `http://127.0.0.1:${String((parameterStore.address() as AddressInfo).port)}`,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    instances.push(child);
    return new Promise((resolve, reject) => {
      let output = "";
      const read = (chunk: Buffer) => {
        output += chunk.toString();
        logs.push(chunk.toString());
        const port = /"api\.started".*?"port":(\d+)/.exec(output)?.[1];
        if (port) resolve(`http://127.0.0.1:${port}/api/v1`);
      };
      child.stdout.on("data", read);
      child.stderr.on("data", read);
      child.once("exit", () => {
        reject(new Error(`The API stopped: ${output}`));
      });
    });
  }

  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, systemClock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    await prepareApiRole(runner, { role, schema: "public" });
    const password = randomBytes(16).toString("hex");
    await db.pool().query(`ALTER ROLE ${role} PASSWORD '${password}'`);

    parameterStore = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString()));
      request.on("end", () => {
        assert.deepEqual(JSON.parse(body), { Name: PARAMETER, WithDecryption: true });
        response.setHeader("content-type", "application/x-amz-json-1.1");
        response.end(JSON.stringify({ Parameter: { Name: PARAMETER, Value: pem } }));
      });
    });
    await new Promise<void>((resolve) => parameterStore.listen(0, "127.0.0.1", resolve));

    const url = new URL(db.env()["DATABASE_URL"] ?? "");
    url.username = role;
    url.password = password;
    addresses.push(...(await Promise.all([start(url.href), start(url.href)])));
  });

  const [first, second] = [() => addresses[0] ?? "", () => addresses[1] ?? ""];
  const post = (address: string, path: string, body?: unknown, headers = {}) =>
    fetch(address + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const me = (address: string, token: string) =>
    fetch(`${address}/me`, { headers: { authorization: `Bearer ${token}` } });

  it("AC-DEV-009: Jari signs in with his email and has only his own rights, in every instance", async () => {
    const signedIn = await post(first(), "/auth/local/email", { email: JARI });
    assert.equal(signedIn.status, 200);
    const { accessToken } = (await signedIn.json()) as { accessToken: string };
    for (const address of addresses) {
      const answer = await me(address, accessToken);
      assert.equal(answer.status, 200);
      const account = (await answer.json()) as { roles: string[]; person: { firstName: string } };
      assert.equal(account.person.firstName, "Jari");
      assert.deepEqual(account.roles, ["referee"]);
      const tasks = await fetch(`${address}/admin/tasks`, {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      assert.equal(tasks.status, 403);
    }

    const cookie = signedIn.headers.get("set-cookie")?.split(";")[0] ?? "";
    assert.equal((await post(second(), "/auth/refresh", undefined, { cookie })).status, 200);
    assert.equal((await post(second(), "/auth/sign-out", undefined, { cookie })).status, 204);
    assert.equal((await me(first(), accessToken)).status, 401);
  });

  it("AC-DEV-009: a token signed with a developer's local key is answered with 401", async () => {
    const developer = await localIdentity(systemClock, createTransactionRunner(db.pool()));
    const { rows } = await db
      .pool()
      .query<{ id: string }>("SELECT id FROM accounts WHERE persona_shortcut LIMIT 1");
    const { accessToken } = await developer.signIn(rows[0]?.id ?? "");
    assert.equal((await me(first(), accessToken)).status, 401);
    const shared = await post(first(), "/auth/local", { accountId: rows[0]?.id });
    const staging = (await shared.json()) as { accessToken: string };
    assert.equal((await me(first(), staging.accessToken)).status, 200);
    await assert.rejects(developer.verify(staging.accessToken));
  });

  it("BR-DEV-013: any new address can sign in, for a first-time profile", async () => {
    const answer = await post(first(), "/auth/local/email", { email: "new.person@judokisa.test" });
    assert.equal(answer.status, 200);
    assert.equal(((await answer.json()) as { accountState: string }).accountState, "needs_profile");
  });

  it("shows only the public half of the key, and neither the key nor an address in the logs", async () => {
    const answer = await fetch(`${first()}/auth/local/jwks`);
    const { keys } = (await answer.json()) as { keys: Record<string, string>[] };
    assert.deepEqual(
      keys.map((key) => Object.keys(key).sort()),
      [["alg", "e", "kid", "kty", "n", "use"]],
    );
    assert.doesNotMatch(logs.join(""), /PRIVATE KEY|@/);
  });
});
