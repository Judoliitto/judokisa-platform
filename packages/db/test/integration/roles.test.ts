import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createTransactionRunner, migrate, prepareApiRole, systemClock } from "../../src/index.ts";
import { onDsql, throwAwayDatabase } from "./helpers.ts";

const migrations = join(import.meta.dirname, "../../migrations");

// On DSQL a role belongs to the whole cluster and nobody can act as it from here. There the
// deploy checks it instead (infra/functions/database.ts).
describe("the API's database role", { skip: onDsql }, () => {
  const role = `judokisa_test_role_${String(process.pid)}`;
  // Before throwAwayDatabase, whose own clean-up closes the connections.
  after(async () => {
    await db.pool().query(`DROP OWNED BY ${role}`);
    await db.pool().query(`DROP ROLE ${role}`);
  });
  const db = throwAwayDatabase();
  const target = { role, schema: "public" };

  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, systemClock, migrations);
    assert.ok((await prepareApiRole(runner, target)) > 0);
  });

  /** What PostgreSQL answers to the API's role: a SQLSTATE, or "ok". */
  async function asApi(sql: string): Promise<string> {
    const client = await db.pool().connect();
    try {
      await client.query("BEGIN");
      await client.query(`SET LOCAL ROLE ${role}`);
      await client.query(sql);
      return "ok";
    } catch (error) {
      return (error as { code: string }).code;
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  }
  const refused = "42501";

  it("adds audit entries but never changes or deletes them", async () => {
    assert.equal(await asApi("SELECT id FROM audit_entries"), "ok");
    assert.equal(await asApi("UPDATE audit_entries SET action = 'x'"), refused);
    assert.equal(await asApi("DELETE FROM audit_entries"), refused);
  });

  it("changes entries but never deletes them", async () => {
    assert.equal(await asApi("UPDATE entries SET status = status"), "ok");
    assert.equal(await asApi("DELETE FROM entries"), refused);
    assert.equal(await asApi("DELETE FROM entry_extra_values"), "ok");
  });

  it("can't touch the migrations or the tables' structure", async () => {
    assert.equal(await asApi("SELECT id FROM schema_migrations"), refused);
    assert.equal(await asApi("DROP TABLE entries"), refused);
    assert.equal(await asApi("CREATE TABLE mine (id uuid)"), refused);
  });

  it("never deletes the records that only change status", async () => {
    for (const table of [
      "accounts",
      "claim_invitations",
      "competitions",
      "delegations",
      "persons",
    ]) {
      assert.equal(await asApi(`SELECT 1 FROM ${table}`), "ok");
      assert.equal(await asApi(`DELETE FROM ${table}`), refused);
    }
  });

  it("changes nothing the second time, and takes back an extra right", async () => {
    const runner = createTransactionRunner(db.pool());
    assert.equal(await prepareApiRole(runner, target), 0);
    await db.pool().query(`GRANT DELETE ON audit_entries TO ${role}`);
    assert.equal(await prepareApiRole(runner, target), 1);
    assert.equal(await asApi("DELETE FROM audit_entries"), refused);
  });

  it("stops at a table without chosen rights, before it changes any", async () => {
    const runner = createTransactionRunner(db.pool());
    await db.pool().query("CREATE TABLE unlisted (id uuid PRIMARY KEY)");
    await db.pool().query(`GRANT DELETE ON audit_entries TO ${role}`);
    await assert.rejects(prepareApiRole(runner, target), /the table unlisted/);
    assert.equal(await asApi("DELETE FROM audit_entries"), "ok");
    assert.equal(await asApi("SELECT id FROM unlisted"), refused);
    await db.pool().query("DROP TABLE unlisted");
    assert.equal(await prepareApiRole(runner, target), 1);
  });

  it("refuses names and ARNs that could carry SQL", async () => {
    const runner = createTransactionRunner(db.pool());
    await assert.rejects(prepareApiRole(runner, { ...target, role: "a; DROP" }), /lower-case/);
    await assert.rejects(prepareApiRole(runner, { ...target, iamRoleArn: "x' --" }), /ARN/);
  });
});
