// Connections to the database. Both speak PostgreSQL's protocol and get the same SQL subset:
// - PostgreSQL, locally and in CI: DATABASE_URL, which holds a password. Never log or print it.
// - Aurora DSQL: DSQL_HOST, DSQL_USER and perhaps DSQL_SCHEMA. There is no password: each new
//   connection signs a short-lived token with the AWS credentials of the process (ADR-0003).
//   Never log the token or the address.
import { DsqlSigner } from "@aws-sdk/dsql-signer";
import pg from "pg";
import type { Env } from "./environment.ts";

export type Pool = pg.Pool;

/** The token goes only to an address of this form, and the region is read from it. */
const dsqlHostPattern = /^[a-z0-9]+\.dsql\.([a-z0-9-]+)\.on\.aws$/;

/** DSQL ends a connection after 60 minutes, so the pool replaces it a little before that. */
const dsqlMaxLifetimeSeconds = 55 * 60;

export function usesDsql(env: Env): boolean {
  return (env["DSQL_HOST"] ?? "") !== "";
}

export function createPool(env: Env, max = 10): Pool {
  const connectionString = env["DATABASE_URL"] ?? "";
  if (usesDsql(env)) {
    if (connectionString !== "") throw new Error("Set DATABASE_URL or DSQL_HOST, not both");
    return survivingPool({ ...dsqlConfig(env), max });
  }
  if (connectionString === "") {
    throw new Error("DATABASE_URL is not set. Run `pnpm bootstrap` to create .env.local");
  }
  return survivingPool({ connectionString, max });
}

/** Without a listener, an unused connection that breaks would end the whole process. */
function survivingPool(config: pg.PoolConfig): Pool {
  const pool = new pg.Pool(config);
  // Nothing to do: the pool has already dropped the connection, and opens a new one when needed.
  pool.on("error", () => undefined);
  return pool;
}

export function dsqlConfig(env: Env): pg.PoolConfig {
  const host = env["DSQL_HOST"] ?? "";
  const region = dsqlHostPattern.exec(host)?.[1];
  if (region === undefined) throw new Error("DSQL_HOST is not the address of a DSQL cluster");
  const user = env["DSQL_USER"] ?? "";
  if (user === "") throw new Error("DSQL_USER is not set");
  // A cluster has one database, so a schema keeps things apart. Unset means "public".
  const schema = env["DSQL_SCHEMA"] ?? "";
  if (!/^[a-z0-9_]*$/.test(schema)) throw new Error("DSQL_SCHEMA must be a lower-case name");
  const signer = new DsqlSigner({ hostname: host, region });
  return {
    host,
    port: 5432,
    user,
    // A cluster has exactly one database.
    database: "postgres",
    ssl: { rejectUnauthorized: true },
    // Called for every new connection. A token is checked only when the connection is opened.
    password: () =>
      user === "admin" ? signer.getDbConnectAdminAuthToken() : signer.getDbConnectAuthToken(),
    maxLifetimeSeconds: dsqlMaxLifetimeSeconds,
    connectionTimeoutMillis: 30_000,
    // The pool waits for the promise, although its type says void.
    // eslint-disable-next-line @typescript-eslint/no-misused-promises
    ...(schema === "" ? {} : { onConnect: useSchema(schema) }),
  };
}

function useSchema(schema: string) {
  return async (client: pg.ClientBase): Promise<void> => {
    await client.query(`SET search_path TO ${schema}`);
  };
}
