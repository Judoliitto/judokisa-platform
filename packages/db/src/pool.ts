// Connections to PostgreSQL (locally, and the same SQL subset as Aurora DSQL; the DSQL adapter
// with IAM tokens comes in slice 0b). DATABASE_URL holds a password: never log or print it.
import pg from "pg";
import type { Env } from "./environment.ts";

export type Pool = pg.Pool;

export function createPool(env: Env, max = 10): Pool {
  const connectionString = env["DATABASE_URL"];
  if (connectionString === undefined || connectionString === "") {
    throw new Error("DATABASE_URL is not set. Run `pnpm bootstrap` to create .env.local");
  }
  return new pg.Pool({ connectionString, max });
}
