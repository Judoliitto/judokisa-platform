import assert from "node:assert/strict";
import { test } from "node:test";
import { runtime } from "@pulumi/pulumi";
import { logRetention } from "../policy/log-retention.ts";

test("the stack registers an API log group with bounded retention", async () => {
  const resources: { type: string; name: string; props: Record<string, unknown> }[] = [];
  await runtime.setMocks(
    {
      newResource({ type, name, inputs }) {
        const props = inputs as Record<string, unknown>;
        resources.push({ type, name, props });
        return { id: name, state: props };
      },
      call({ token }) {
        throw new Error(`The offline stack has no fixture for the provider call ${token}.`);
      },
    },
    "judokisa",
    "pr-1",
  );
  await import("../src/index.ts");
  await runtime.disconnect();

  const logGroups = resources.filter(({ type }) => type === "aws:cloudwatch/logGroup:LogGroup");
  assert.ok(
    logGroups.some(({ name }) => name === "api-logs"),
    "The API log group is missing.",
  );

  const violations: string[] = [];
  for (const resource of logGroups) {
    logRetention.validateResource(resource, (message) => violations.push(message));
  }
  assert.deepEqual(violations, []);
});
