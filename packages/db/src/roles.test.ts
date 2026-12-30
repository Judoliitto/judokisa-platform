import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { readMigrations } from "./migrate.ts";
import { apiRights, apiRightsTo } from "./roles.ts";

/** The tables that exist after all migrations. The runner makes its own. */
async function migratedTables(): Promise<string[]> {
  const tables = new Set(["schema_migrations"]);
  for (const { id, sql } of await readMigrations(join(import.meta.dirname, "../migrations"))) {
    const code = sql.replace(/--.*$/gm, "");
    if (!/\b(CREATE|DROP)\s+TABLE\b|\bRENAME\s+TO\b/i.test(code)) continue;
    const [, verb, name] =
      /^\s*(CREATE|DROP)\s+TABLE\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?([a-z0-9_]+)\s*(?:\(|;|$)/i.exec(
        code,
      ) ?? [];
    assert.ok(verb && name, `This test can't read the table in ${id}`);
    if (verb.toUpperCase() === "CREATE") tables.add(name);
    else tables.delete(name);
  }
  return [...tables].sort();
}

describe("the API role's rights", () => {
  it("are chosen for every table in the migrations, and for no other", async () => {
    assert.deepEqual(Object.keys(apiRights).sort(), await migratedTables());
  });

  it("are refused for a table that isn't listed", () => {
    assert.throws(() => apiRightsTo("new_table"), /Choose the API's rights to the table new_table/);
    assert.throws(() => apiRightsTo("constructor"), /Choose the API's rights/);
  });
});
