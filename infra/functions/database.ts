// Two functions that a deploy starts (README.md "The database"). They take no input. What they
// answer and log is public, so it is only yes or no and a code: a message could have an address.
import { createPool, type Pool } from "@judokisa/db/pool";
import { prepareApiRole } from "@judokisa/db/roles";
import { createTransactionRunner } from "@judokisa/db/transaction";

export type Answer = { ok: true } | { ok: false; code: string };

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}.`);
  return value;
}

/** A SQLSTATE or a network error such as ETIMEDOUT. Never the message. */
function codeOf(error: unknown): string {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? code : "unknown";
}

async function answer(work: (pool: Pool) => Promise<Answer>): Promise<Answer> {
  let pool: Pool | undefined;
  try {
    pool = createPool(process.env, 1);
    return await work(pool);
  } catch (error) {
    const code = codeOf(error);
    console.error({ event: "database_function_failed", code });
    return { ok: false, code };
  } finally {
    await pool?.end().catch(() => undefined);
  }
}

/** Runs as `admin`. */
export function setUp(): Promise<Answer> {
  return answer(async (pool) => {
    const changes = await prepareApiRole(createTransactionRunner(pool), {
      role: setting("API_ROLE"),
      schema: setting("API_SCHEMA"),
      iamRoleArn: setting("API_IAM_ROLE"),
    });
    console.log({ event: "api_role_prepared", changes });
    return { ok: true };
  });
}

/** Runs as the API: it can connect, and it can't make tables. */
export function check(): Promise<Answer> {
  return answer(async (pool) => {
    const { rows } = await pool.query<{ role: string; schema: string | null }>(
      "SELECT current_user AS role, current_schema() AS schema",
    );
    if (rows[0]?.role !== setting("DSQL_USER") || rows[0].schema !== setting("DSQL_SCHEMA")) {
      return { ok: false, code: "wrong_role_or_schema" };
    }
    // Rolled back in any case, so nothing is left behind.
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE TABLE must_be_refused (id uuid PRIMARY KEY)");
      return { ok: false, code: "can_make_tables" };
    } catch (error) {
      const code = codeOf(error);
      return code === "42501" ? { ok: true } : { ok: false, code };
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });
}
