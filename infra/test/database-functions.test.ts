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
  process.env["LAMBDA_TASK_ROOT"] = "/var/task";
  process.env["API_SCHEMA"] = "judokisa";
  assert.deepEqual(await check(), { ok: false, code: "unknown" });
  // This one stops the deploy, so it throws.
  await assert.rejects(setUp(), { message: "Database setup failed at settings: unknown" });
  log.mock.restore();

  assert.deepEqual(logged, [[{ event: "database_function_failed", code: "unknown" }]]);
});
