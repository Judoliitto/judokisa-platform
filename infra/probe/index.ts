// A throwaway stack with the smallest version of everything that staging needs. It shows whether
// the account, the CI roles and Pulumi work together. It holds no data.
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

const allow = (action: string | string[], resource: pulumi.Input<string>) => ({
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

/** A bucket that nobody outside the account can read. AWS encrypts it without being asked. */
function privateBucket(use: string, bucketName: string) {
  const bucket = new aws.s3.Bucket(use, {
    bucket: bucketName,
    tags: { Name: name },
  });
  new aws.s3.BucketPublicAccessBlock(use, {
    bucket: bucket.id,
    blockPublicAcls: true,
    blockPublicPolicy: true,
    ignorePublicAcls: true,
    restrictPublicBuckets: true,
  });
  return bucket;
}

// Uploaded files: only the function uses them.
const files = privateBucket("files", `judokisa-files-${stack}-${accountId}`);

// Staging's bucket for files keeps old versions, and CI has no right to delete them. So the probe
// tries the settings on a bucket that stays empty, because it couldn't delete another one.
const versioned = privateBucket("versioned", `judokisa-files-${stack}-versioned-${accountId}`);
const versioning = new aws.s3.BucketVersioning("versioned", {
  bucket: versioned.id,
  versioningConfiguration: { status: "Enabled" },
});
new aws.s3.BucketLifecycleConfiguration(
  "versioned",
  {
    bucket: versioned.id,
    rules: [
      {
        id: "old-versions",
        status: "Enabled",
        filter: { prefix: "" },
        noncurrentVersionExpiration: { noncurrentDays: 1 },
      },
    ],
  },
  { dependsOn: versioning },
);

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
      allow(
        ["s3:DeleteObject", "s3:GetObject", "s3:PutObject"],
        pulumi.interpolate`${files.arn}/*`,
      ),
      allow("s3:ListBucket", files.arn),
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
        FILES_BUCKET: files.bucket,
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

// The website's static files: CloudFront reads a private bucket.
const web = privateBucket("web", `judokisa-web-${stack}-${accountId}`);
const page = new aws.s3.BucketObjectv2("web", {
  bucket: web.id,
  key: "probe.txt",
  content: "probe",
  contentType: "text/plain",
});
const access = new aws.cloudfront.OriginAccessControl("web", {
  name,
  originAccessControlOriginType: "s3",
  signingBehavior: "always",
  signingProtocol: "sigv4",
});
const cache = new aws.cloudfront.CachePolicy("web", {
  name,
  minTtl: 0,
  defaultTtl: 60,
  maxTtl: 60,
  parametersInCacheKeyAndForwardedToOrigin: {
    cookiesConfig: { cookieBehavior: "none" },
    headersConfig: { headerBehavior: "none" },
    queryStringsConfig: { queryStringBehavior: "none" },
  },
});
const site = new aws.cloudfront.Distribution("web", {
  enabled: true,
  comment: name,
  priceClass: "PriceClass_100",
  origins: [
    {
      originId: "files",
      domainName: web.bucketRegionalDomainName,
      originAccessControlId: access.id,
    },
  ],
  defaultCacheBehavior: {
    targetOriginId: "files",
    viewerProtocolPolicy: "redirect-to-https",
    allowedMethods: ["GET", "HEAD"],
    cachedMethods: ["GET", "HEAD"],
    cachePolicyId: cache.id,
  },
  restrictions: { geoRestriction: { restrictionType: "none" } },
  viewerCertificate: { cloudfrontDefaultCertificate: true },
  tags: { Name: name },
});
new aws.s3.BucketPolicy("web", {
  bucket: web.id,
  policy: pulumi.jsonStringify({
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Principal: { Service: "cloudfront.amazonaws.com" },
        Action: "s3:GetObject",
        Resource: pulumi.interpolate`${web.arn}/*`,
        Condition: { StringEquals: { "AWS:SourceArn": site.arn } },
      },
    ],
  }),
});

// The cost alert without a receiver.
new aws.budgets.Budget("cost", {
  name,
  budgetType: "COST",
  timeUnit: "MONTHLY",
  limitAmount: "1",
  limitUnit: "USD",
});

export const url = stage.invokeUrl;
export const queueUrl = queue.url;
export const parameterName = parameter.name;
export const siteUrl = pulumi.interpolate`https://${site.domainName}/${page.key}`;
export const bucketUrl = pulumi.interpolate`https://${web.bucketRegionalDomainName}/${page.key}`;
