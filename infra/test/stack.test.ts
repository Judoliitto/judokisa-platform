import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { mockSignInKey } from "../src/mock-sign-in.ts";
import { environments, offlineStack } from "./support/offline-stack.ts";
import { violations } from "./support/policy-pack.ts";

/** Pulumi marks a value with this key when it must be encrypted in the state. */
const secretMark = "4dabf18193072939515e22adb298388d";

process.env["AWS_ACCOUNT_ID"] = "000000000000";
process.env["COST_ALERT_EMAIL"] = "alerts@example.com";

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
      ...(environment === "staging" && {
        JUDOKISA_MOCK_SIGN_IN: "on",
        JUDOKISA_MOCK_SIGN_IN_KEY: "/judokisa/staging/mock-sign-in-key",
      }),
    });
  });
}

// 1769 MB gives a function one whole processor, which shortens a cold start (#1083).
test("the website and the API have a whole processor, and the database functions keep 512 MB", async () => {
  for (const environment of environments) {
    const resources = await offlineStack(environment);
    const sizes = Object.fromEntries(
      resources
        .filter(({ type }) => type === "aws:lambda/function:Function")
        .map(({ name, props }) => [name, props.memorySize]),
    );
    assert.deepEqual(sizes, {
      api: 1769,
      web: 1769,
      "database-check": 512,
      "database-setup": 512,
      ...(environment === "staging" && { "database-reset": 512 }),
    });
  }
});

test("the site's checks and alarms are on or off by the environment's settings", async () => {
  const kinds = async (setting: string) =>
    (await offlineStack("staging", { "judokisa:siteChecks": setting })).filter(({ type }) =>
      /route53|metricAlarm|sns\//.test(type),
    );
  assert.deepEqual(await kinds("false"), []);

  const on = await kinds("true");
  assert.deepEqual(
    on
      .filter(({ type }) => type === "aws:route53/healthCheck:HealthCheck")
      .map(({ props }) => [props.fqdn, props.resourcePath, props.type, props.regions]),
    [
      // The website's own address, so that CloudFront's cache can't answer for it.
      ["web.gateway.test", "/?menneet=1", "HTTPS", ["eu-west-1", "us-east-1", "ap-southeast-1"]],
      [
        "web.cloudfront.test",
        "/api/v1/health",
        "HTTPS",
        ["eu-west-1", "us-east-1", "ap-southeast-1"],
      ],
    ],
  );
  const alarms = on.filter(({ type }) => type === "aws:cloudwatch/metricAlarm:MetricAlarm");
  assert.equal(alarms.length, 2);
  for (const { props, providerRegion } of alarms) {
    assert.equal(providerRegion, "us-east-1");
    // Down for 3 minutes, also when nothing is reported, and an email both ways.
    assert.deepEqual(
      [props.evaluationPeriods, props.period, props.treatMissingData],
      [3, 60, "breaching"],
    );
    assert.deepEqual(props.alarmActions, ["arn:aws:sns/topic:Topic:alerts"]);
    assert.deepEqual(props.okActions, props.alarmActions);
  }
  const receiver = on.find(({ type }) => type.endsWith(":TopicSubscription"));
  assert.deepEqual(receiver?.props.endpoint, {
    [secretMark]: "1b47061264138c4ac30d75fd1eb44270",
    value: "alerts@example.com",
  });
});

test("staging tells about its costs, and the receiver's address is a secret", async () => {
  const resources = await offlineStack("staging");
  const [budget, ...others] = resources.filter(({ type }) => type === "aws:budgets/budget:Budget");
  assert.equal(others.length, 0);
  assert.equal(budget?.props.limitAmount, "20");
  assert.equal(budget.props.timeUnit, "MONTHLY");

  const alerts = budget.props.notifications as Record<string, unknown>[];
  const passing = alerts.map((alert) => [
    alert["notificationType"],
    alert["threshold"],
    alert["thresholdType"],
  ]);
  for (const expected of [
    ["FORECASTED", 80, "PERCENTAGE"],
    ["FORECASTED", 100, "PERCENTAGE"],
    ["ACTUAL", 80, "PERCENTAGE"],
  ]) {
    assert.ok(
      passing.some((alert) => isDeepStrictEqual(alert, expected)),
      `No alert for ${expected.join(" ")}.`,
    );
  }

  for (const { subscriberEmailAddresses } of alerts) {
    assert.deepEqual(subscriberEmailAddresses, {
      [secretMark]: "1b47061264138c4ac30d75fd1eb44270",
      value: ["alerts@example.com"],
    });
  }
  // What Pulumi keeps in the state after AWS has answered.
  assert.ok(secretMark in (budget.outputs?.["notifications"] as object));
});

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

test("only staging has mock sign-in, and only the API may read its key, which isn't in the stack", async () => {
  assert.equal(mockSignInKey("production"), undefined);
  for (const environment of environments) {
    const resources = await offlineStack(environment);
    const staging = environment === "staging";
    const readers = resources
      .filter(({ type }) => type === "aws:iam/rolePolicy:RolePolicy")
      .flatMap(({ name, props }) => {
        const { Statement } = JSON.parse(String(props.policy)) as {
          Statement: { Action: string | string[]; Resource: string }[];
        };
        return Statement.filter(({ Action }) => String(Action).includes("ssm:")).map(
          ({ Action, Resource }) => [name, Action, Resource],
        );
      });
    const parameter =
      "arn:aws:ssm:eu-north-1:000000000000:parameter/judokisa/staging/mock-sign-in-key";
    assert.deepEqual(readers, staging ? [["api", "ssm:GetParameter", parameter]] : []);
    // Pulumi would keep a copy of the key in its state.
    assert.ok(!resources.some(({ type }) => type.startsWith("aws:ssm/")));
    const web = resources.find(
      ({ type, name }) => type === "aws:lambda/function:Function" && name === "web",
    );
    const { variables } = web?.props.environment as { variables: Record<string, string> };
    assert.equal(variables["JUDOKISA_MOCK_SIGN_IN"], staging ? "on" : undefined);
  }
});
