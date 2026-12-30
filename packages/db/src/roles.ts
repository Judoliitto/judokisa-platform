// The API's own database role, and exactly the rights it needs (privacy-and-data.md §7). Run as the
// owner of the tables after each migration; running it again changes only what differs.
import type { TransactionRunner } from "./transaction.ts";

const everything = ["DELETE", "INSERT", "SELECT", "UPDATE"];

/** Records that change status instead of being deleted (domain-model.md §1 "Rules"). */
const kept = ["accounts", "claim_invitations", "competitions", "delegations", "entries", "persons"];

const limited = new Map<string, readonly string[]>([
  ...kept.map((table) => [table, ["INSERT", "SELECT", "UPDATE"]] as const),
  // Append-only.
  ["audit_entries", ["INSERT", "SELECT"]],
  // For the migration runner and for the local sign-in only.
  ["schema_migrations", []],
  ["local_identities", []],
]);

export function apiRightsTo(table: string): readonly string[] {
  return limited.get(table) ?? everything;
}

export interface ApiRole {
  role: string;
  /** Where our tables are. */
  schema: string;
  /** On DSQL, the only IAM role that may connect as this database role. */
  iamRoleArn?: string;
}

const namePattern = /^[a-z][a-z0-9_]*$/;
const arnPattern = /^arn:aws:iam::\d{12}:role\/[\w+=,.@-]+$/;

/** Makes the role if needed and brings its rights up to date. Returns the number of changes. */
export async function prepareApiRole(runner: TransactionRunner, target: ApiRole): Promise<number> {
  const { role, schema, iamRoleArn } = target;
  if (!namePattern.test(role) || !namePattern.test(schema)) {
    throw new Error("The role and the schema must be lower-case names");
  }
  if (iamRoleArn !== undefined && !arnPattern.test(iamRoleArn)) {
    throw new Error("Not the ARN of an IAM role");
  }
  let changes = 0;
  // DSQL allows one such statement in a transaction.
  const change = async (sql: string) => {
    await runner.write("db.api_role", (tx) => tx.query(sql));
    changes++;
  };
  const read = async <Row extends Record<string, unknown>>(sql: string, values: unknown[]) =>
    (await runner.write("db.api_role_read", (tx) => tx.query<Row>(sql, values))).rows;

  const schemas = await read("SELECT 1 FROM pg_namespace WHERE nspname = $1", [schema]);
  if (schemas.length === 0) await change(`CREATE SCHEMA ${schema}`);
  const roles = await read("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
  if (roles.length === 0) await change(`CREATE ROLE ${role} WITH LOGIN`);

  if (iamRoleArn !== undefined) {
    const allowed = await read<{ arn: string }>(
      "SELECT arn FROM sys.iam_pg_role_mappings WHERE pg_role_name = $1",
      [role],
    );
    for (const { arn } of allowed) {
      if (arn === iamRoleArn) continue;
      if (!arnPattern.test(arn)) throw new Error("The role has an unexpected IAM mapping");
      await change(`AWS IAM REVOKE ${role} FROM '${arn}'`);
    }
    if (!allowed.some(({ arn }) => arn === iamRoleArn)) {
      await change(`AWS IAM GRANT ${role} TO '${iamRoleArn}'`);
    }
  }

  // Harmless to repeat, so not looked up or counted.
  await runner.write("db.api_role", (tx) => tx.query(`GRANT USAGE ON SCHEMA ${schema} TO ${role}`));

  const tables = await read<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = $1 AND table_type = 'BASE TABLE' ORDER BY table_name`,
    [schema],
  );
  if (tables.length === 0) return changes;
  const grants = await read<{ name: string; right: string }>(
    `SELECT table_name AS name, privilege_type AS right FROM information_schema.role_table_grants
      WHERE table_schema = $1 AND grantee = $2`,
    [schema, role],
  );
  for (const { name } of tables) {
    if (!namePattern.test(name)) throw new Error("A table has an unexpected name");
    const now = grants.filter((grant) => grant.name === name).map(({ right }) => right);
    const wanted = apiRightsTo(name);
    const extra = now.filter((right) => !wanted.includes(right));
    const missing = wanted.filter((right) => !now.includes(right));
    if (extra.length > 0) {
      await change(`REVOKE ${extra.join(", ")} ON ${schema}.${name} FROM ${role}`);
    }
    if (missing.length > 0) {
      await change(`GRANT ${missing.join(", ")} ON ${schema}.${name} TO ${role}`);
    }
  }
  return changes;
}
