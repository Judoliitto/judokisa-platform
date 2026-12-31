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
    const logs = (use: string) => `arn:aws:cloudwatch/logGroup:LogGroup:${use}-logs`;
    assert.deepEqual(rights, [
      ["api", "dsql:DbConnect", database],
      ["database-setup", "dsql:DbConnectAdmin", database],
      // The website writes its log and nothing else: it reads through the API.
      ["web", ["logs:CreateLogStream", "logs:PutLogEvents"], `${logs("web")}:*`],
    ]);
    const functions = ofType("aws:lambda/function:Function");
    assert.deepEqual(functions.map(({ name, props }) => [name, props.role]).sort(), [
      ["api", "arn:aws:iam/role:Role:api"],
      ["database-check", "arn:aws:iam/role:Role:api"],
      ...(environment === "staging"
        ? [["database-reset", "arn:aws:iam/role:Role:database-setup"]]
        : []),
      ["database-setup", "arn:aws:iam/role:Role:database-setup"],
      ["web", "arn:aws:iam/role:Role:web"],
    ]);
    // Only our API Gateway can start the API and the website, and nothing but CI's own right the
    // other functions.
    assert.deepEqual(
      ofType("aws:lambda/permission:Permission").map(({ props }) => props),
      [
        {
          function: `judokisa-${environment}-api`,
          action: "lambda:InvokeFunction",
          principal: "apigateway.amazonaws.com",
          sourceArn: "execution:api/*/*",
        },
        {
          function: `judokisa-${environment}-web`,
          action: "lambda:InvokeFunction",
          principal: "apigateway.amazonaws.com",
          sourceArn: "execution:web/*/*",
        },
      ],
    );
  });

  test(`the API of ${environment} has a locked address and a request limit`, async () => {
    const resources = await offlineStack(environment);
    const ofType = (type: string) => resources.filter((resource) => resource.type === type);

    assert.deepEqual(
      ofType("aws:apigatewayv2/api:Api").map(({ name, protect }) => [name, protect]),
      [
        ["api", true],
        ["web", false],
      ],
    );
    const stages = ofType("aws:apigatewayv2/stage:Stage");
    assert.equal(stages.length, 2);
    for (const { props } of stages) {
      assert.deepEqual(props.defaultRouteSettings, {
        throttlingRateLimit: 20,
        throttlingBurstLimit: 40,
      });
    }
    const api = ofType("aws:lambda/function:Function").find(({ name }) => name === "api");
    const { variables } = api?.props.environment as { variables: Record<string, string> };
    assert.deepEqual(variables, {
      DSQL_HOST: "offline.dsql.eu-north-1.on.aws",
      DSQL_USER: "judokisa_api",
      DSQL_SCHEMA: "judokisa",
      JUDOKISA_ENV: environment,
      JUDOKISA_API_ACCESS: "open",
      NODE_OPTIONS: "--enable-source-maps",
    });
  });
}

test("the API's new code waits for the migrations, and only staging gets the sample data", async () => {
  for (const environment of environments) {
    const resources = await offlineStack(environment);
    const named = (type: string, name: string) =>
      resources.find((resource) => resource.type === type && resource.name === name);
    const invocation = named("aws:lambda/invocation:Invocation", "database-setup");
    const setup = named("aws:lambda/function:Function", "database-setup");
    const api = named("aws:lambda/function:Function", "api");
    assert.equal(invocation?.props.functionName, `judokisa-${environment}-database-setup`);
    assert.ok(invocation.urn && api?.dependsOn?.includes(invocation.urn));

    const { variables } = setup?.props.environment as { variables: Record<string, string> };
    assert.equal(variables["SAMPLE_DATA"], environment === "staging" ? "yes" : "no");
    assert.equal(variables["JUDOKISA_ENV"], environment);
  }
});
