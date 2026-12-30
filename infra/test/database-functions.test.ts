import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { check, setUp } from "../functions/database.ts";

test("a failure answers and logs only a code", async () => {
  const logged: unknown[] = [];
  const log = mock.method(console, "error", (...line: unknown[]) => logged.push(line));
  // Refused before any connection: the error message has the setting's name, the answer doesn't.
  process.env["DSQL_HOST"] = "secret-address.example.com";
  process.env["DSQL_USER"] = "admin";
  delete process.env["DATABASE_URL"];
  for (const run of [setUp, check]) assert.deepEqual(await run(), { ok: false, code: "unknown" });
  log.mock.restore();

  assert.deepEqual(logged, [
    [{ event: "database_function_failed", code: "unknown" }],
    [{ event: "database_function_failed", code: "unknown" }],
  ]);
});
