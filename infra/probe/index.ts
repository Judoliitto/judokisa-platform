// A throwaway stack with the smallest version of everything the API pilot needs. It shows
// whether the account, the CI roles and Pulumi work together. It holds no data.
import { fileURLToPath } from "node:url";
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import { buildSync } from "esbuild";

const accountId = process.env["AWS_ACCOUNT_ID"];
if (!accountId) throw new Error("Set AWS_ACCOUNT_ID.");

const stack = pulumi.getStack();
const name = `judokisa-${stack}`;

/** A role that only `service` can use. CI may create it only with the boundary. */
const appRole = (use: string, service: string) =>
  new aws.iam.Role(use, {
    name: `judokisa-app-${stack}-${use}`,
    permissionsBoundary: `arn:aws:iam::${accountId}:policy/judokisa-app-boundary`,
    assumeRolePolicy: JSON.stringify({
      Version: "2012-10-17",
      Statement: [{ Effect: "Allow", Principal: { Service: service }, Action: "sts:AssumeRole" }],
    }),
  });

const allow = (action: string, resource: pulumi.Input<string>) => ({
  Effect: "Allow",
  Action: action,
  Resource: resource,
});

const logs = new aws.cloudwatch.LogGroup("logs", {
  name: `/judokisa/${stack}/api`,
  // The probe sets a forbidden value to see that the policy pack stops it.
  retentionInDays: Number(process.env["LOG_RETENTION_DAYS"] ?? 1),
});

const database = new aws.dsql.Cluster("database", {
  deletionProtectionEnabled: false,
  // The policy protected-database lets only a throwaway cluster be without its locks.
  tags: { Name: `throwaway-${stack}` },
});

// Marked secret so that Pulumi has to encrypt and decrypt it with the account's KMS key.
const parameter = new aws.ssm.Parameter("parameter", {
  name: `/judokisa/${stack}/value`,
  type: "SecureString",
  value: pulumi.secret("probe"),
});

const apiRole = appRole("api", "lambda.amazonaws.com");
const apiPolicy = new aws.iam.RolePolicy("api", {
  role: apiRole.name,
  policy: pulumi.jsonStringify({
    Version: "2012-10-17",
    Statement: [
      allow("logs:CreateLogStream", pulumi.interpolate`${logs.arn}:*`),
      allow("logs:PutLogEvents", pulumi.interpolate`${logs.arn}:*`),
      allow("dsql:DbConnectAdmin", database.arn),
      allow("ssm:GetParameter", parameter.arn),
    ],
  }),
});

const bundle = buildSync({
  entryPoints: [fileURLToPath(new URL("handler.ts", import.meta.url))],
  bundle: true,
  write: false,
  platform: "node",
  target: "node24",
  format: "cjs",
  external: ["pg-native"],
});
const code = bundle.outputFiles[0]?.text;
if (!code) throw new Error("The handler bundle is empty.");

const handler = new aws.lambda.Function(
  "api",
  {
    name: `${name}-api`,
    role: apiRole.arn,
    runtime: "nodejs24.x",
    architectures: ["arm64"],
    handler: "index.handler",
    code: new pulumi.asset.AssetArchive({ "index.js": new pulumi.asset.StringAsset(code) }),
    memorySize: 512,
    timeout: 20,
    loggingConfig: { logFormat: "JSON", logGroup: logs.name },
    environment: {
      variables: {
        DATABASE_HOST: pulumi.interpolate`${database.identifier}.dsql.eu-north-1.on.aws`,
        PARAMETER_NAME: parameter.name,
      },
    },
  },
  { dependsOn: apiPolicy },
);

const api = new aws.apigatewayv2.Api("api", { name, protocolType: "HTTP" });
const integration = new aws.apigatewayv2.Integration("api", {
  apiId: api.id,
  integrationType: "AWS_PROXY",
  integrationUri: handler.arn,
  payloadFormatVersion: "2.0",
});
const route = new aws.apigatewayv2.Route("api", {
  apiId: api.id,
  routeKey: "GET /",
  target: pulumi.interpolate`integrations/${integration.id}`,
  // No anonymous calls, although the answer is only two booleans.
  authorizationType: "AWS_IAM",
});
const stage = new aws.apigatewayv2.Stage(
  "api",
  {
    apiId: api.id,
    name: "$default",
    autoDeploy: true,
    defaultRouteSettings: { throttlingBurstLimit: 5, throttlingRateLimit: 5 },
  },
  { dependsOn: route },
);
new aws.lambda.Permission("api", {
  function: handler.name,
  action: "lambda:InvokeFunction",
  principal: "apigateway.amazonaws.com",
  sourceArn: pulumi.interpolate`${api.executionArn}/*/*`,
});

// The nightly job's path without the job: a schedule that uses its own role to send a message.
const queue = new aws.sqs.Queue("jobs", { name, messageRetentionSeconds: 3600 });
const schedulerRole = appRole("jobs", "scheduler.amazonaws.com");
const schedulerPolicy = new aws.iam.RolePolicy("jobs", {
  role: schedulerRole.name,
  policy: pulumi.jsonStringify({
    Version: "2012-10-17",
    Statement: [allow("sqs:SendMessage", queue.arn)],
  }),
});
new aws.scheduler.Schedule(
  "jobs",
  {
    name,
    scheduleExpression: "rate(1 minute)",
    flexibleTimeWindow: { mode: "OFF" },
    target: { arn: queue.arn, roleArn: schedulerRole.arn, input: "{}" },
  },
  { dependsOn: schedulerPolicy },
);

export const url = stage.invokeUrl;
export const queueUrl = queue.url;
export const parameterName = parameter.name;
