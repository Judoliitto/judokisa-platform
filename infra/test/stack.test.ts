import assert from "node:assert/strict";
import { test } from "node:test";
import { runtime } from "@pulumi/pulumi";
import { logRetention } from "../policy/log-retention.ts";

process.env["AWS_ACCOUNT_ID"] = "000000000000";

test("the stack registers an API log group with bounded retention, and a locked database", async () => {
  const resources: { type: string; name: string; props: Record<string, unknown> }[] = [];
  await runtime.setMocks(
    {
      newResource({ type, name, inputs }) {
        const props = inputs as Record<string, unknown>;
        resources.push({ type, name, props });
        // What AWS would tell about a resource. Not real.
        const state = { arn: `arn:${type}:${name}`, identifier: "offline", region: "eu-north-1" };
        return { id: name, state: { ...state, ...props } };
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

  // The mocks don't tell the protect option. The policy checks it in every preview and deploy.
  const databases = resources.filter(({ type }) => type === "aws:dsql/cluster:Cluster");
  assert.deepEqual(
    databases.map(({ name, props }) => ({ name, props })),
    [
      {
        name: "database",
        props: { deletionProtectionEnabled: true, tags: { Name: "judokisa-pr-1" } },
      },
    ],
  );

  // Only the setup function may sign in as admin; the API's role may not.
  const rights = resources
    .filter(({ type }) => type === "aws:iam/rolePolicy:RolePolicy")
    .map(({ name, props }) => {
      const { Statement } = JSON.parse(String(props.policy)) as {
        Statement: { Action: string | string[]; Resource: string }[];
      };
      return [name, Statement[0]?.Action, Statement[0]?.Resource];
    })
    .sort();
  const database = "arn:aws:dsql/cluster:Cluster:database";
  assert.deepEqual(rights, [
    ["api", "dsql:DbConnect", database],
    ["database-setup", "dsql:DbConnectAdmin", database],
  ]);
  const functions = resources.filter(({ type }) => type === "aws:lambda/function:Function");
  assert.deepEqual(functions.map(({ name, props }) => [name, props.role]).sort(), [
    ["database-check", "arn:aws:iam/role:Role:api"],
    ["database-setup", "arn:aws:iam/role:Role:database-setup"],
  ]);
  // Nothing but CI's own right to functions can start them.
  assert.ok(!resources.some(({ type }) => type.startsWith("aws:lambda/permission")));
});
