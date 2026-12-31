// The API's own database role, and exactly the rights it needs (privacy-and-data.md §7). Run as the
// owner of the tables after each migration; running it again changes only what differs.
import type { TransactionRunner } from "./transaction.ts";

const everything = ["DELETE", "INSERT", "SELECT", "UPDATE"];
/** Records that change status instead of being deleted (domain-model.md §1 "Rules"). */
const kept = ["INSERT", "SELECT", "UPDATE"];
const appendOnly = ["INSERT", "SELECT"];
/** For the migration runner only. */
const none: readonly string[] = [];

/** Every table by name: a new one gets no rights until they are chosen here (roles.test.ts). */
export const apiRights: Readonly<Record<string, readonly string[]>> = {
  accounts: kept,
  action_tokens: everything,
  administration_locks: everything,
  app_clients: everything,
  app_credentials: everything,
  app_requests: everything,
  audit_entries: appendOnly,
  categories: everything,
  category_weight_classes: everything,
  claim_invitations: kept,
  club_memberships: everything,
  clubs: everything,
  competition_creation_results: everything,
  competition_referee_needs: everything,
  competition_results: everything,
  competition_slug_redirects: everything,
  competition_staff: everything,
  competition_video_streams: everything,
  competitions: kept,
  delegations: kept,
  entries: kept,
  entry_extra_values: everything,
  entry_participants: everything,
  extra_field_definitions: everything,
  federation_roles: everything,
  judoshiai_exports: everything,
  // Mock sign-in, until Cognito replaces it in slice 0c. Other queries read the email from here.
  local_identities: ["DELETE", "INSERT", "SELECT"],
  matches: everything,
  outbound_messages: everything,
  pages: everything,
  person_club_blocks: everything,
  person_match_locks: everything,
  persons: kept,
  placements: everything,
  result_classes: everything,
  result_competitors: everything,
  result_files: everything,
  result_sets: everything,
  results_uploads: everything,
  schema_migrations: none,
  sessions: everything,
};

export function apiRightsTo(table: string): readonly string[] {
  const rights = Object.hasOwn(apiRights, table) ? apiRights[table] : undefined;
  if (rights === undefined) {
    throw new Error(`Choose the API's rights to the table ${table} in packages/db/src/roles.ts`);
  }
  return rights;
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
  // All of them before the first change, so that an unknown table leaves every right as it was.
  const wantedRights = tables.map(({ name }) => {
    if (!namePattern.test(name)) throw new Error("A table has an unexpected name");
    return { name, wanted: apiRightsTo(name) };
  });
  const grants = await read<{ name: string; right: string }>(
    `SELECT table_name AS name, privilege_type AS right FROM information_schema.role_table_grants
      WHERE table_schema = $1 AND grantee = $2`,
    [schema, role],
  );
  for (const { name, wanted } of wantedRights) {
    const now = grants.filter((grant) => grant.name === name).map(({ right }) => right);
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
