import assert from "node:assert/strict";
import { test } from "node:test";
import { environments, offlineStack } from "./support/offline-stack.ts";
import { violations } from "./support/policy-pack.ts";

process.env["AWS_ACCOUNT_ID"] = "000000000000";

test("there is a settings file for staging", () => {
  assert.ok(environments.includes("staging"));
});

for (const environment of environments) {
  test(`the stack of ${environment} follows every policy and gives only the expected rights`, async () => {
    const resources = await offlineStack(environment);
    const ofType = (type: string) => resources.filter((resource) => resource.type === type);

    assert.deepEqual(await violations(resources), []);

    assert.ok(
      ofType("aws:cloudwatch/logGroup:LogGroup").some(({ name }) => name === "api-logs"),
      "The API log group is missing.",
    );
    assert.deepEqual(
      ofType("aws:dsql/cluster:Cluster").map(({ name, props, protect }) => ({
        name,
        props,
        protect,
      })),
      [
        {
          name: "database",
          props: { deletionProtectionEnabled: true, tags: { Name: `judokisa-${environment}` } },
          protect: true,
        },
      ],
    );

    // Only the setup function may sign in as admin; the API's role may not.
    const rights = ofType("aws:iam/rolePolicy:RolePolicy")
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
    const functions = ofType("aws:lambda/function:Function");
    assert.deepEqual(functions.map(({ name, props }) => [name, props.role]).sort(), [
      ["database-check", "arn:aws:iam/role:Role:api"],
      ["database-setup", "arn:aws:iam/role:Role:database-setup"],
    ]);
    // Nothing but CI's own right to functions can start them.
    assert.ok(!resources.some(({ type }) => type.startsWith("aws:lambda/permission")));
  });
}
