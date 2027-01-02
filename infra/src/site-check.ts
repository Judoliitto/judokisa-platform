import { MetricAlarm } from "@pulumi/aws/cloudwatch/metricAlarm.js";
import { RolePolicy } from "@pulumi/aws/iam/rolePolicy.js";
import { Function as LambdaFunction } from "@pulumi/aws/lambda/function.js";
import { FunctionEventInvokeConfig } from "@pulumi/aws/lambda/functionEventInvokeConfig.js";
import { Schedule } from "@pulumi/aws/scheduler/schedule.js";
import { Topic } from "@pulumi/aws/sns/topic.js";
import { TopicSubscription } from "@pulumi/aws/sns/topicSubscription.js";
import { asset, interpolate, jsonStringify, type Output, secret } from "@pulumi/pulumi";
import { appRole, bundle } from "./database-functions.ts";
import { createSiteCheckLogGroup } from "./logging.ts";

/** Minutes in a row that must fail before an email goes. */
const FAILED_MINUTES = 5;

/**
 * Calls the site once a minute, and sends an email when it has failed for 5 minutes, and another
 * when it answers again (operations.md §3 and §7). The calls also keep the functions awake.
 */
export function createSiteCheck(
  stack: string,
  accountId: string,
  /** CloudFront's address. */
  site: Output<string>,
  receiver: string,
): void {
  const name = `judokisa-${stack}-site-check`;
  const logs = createSiteCheckLogGroup(stack);
  const role = appRole(stack, accountId, "site-check", "lambda.amazonaws.com");
  const rights = new RolePolicy("site-check", {
    role: role.name,
    policy: jsonStringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Action: ["logs:CreateLogStream", "logs:PutLogEvents"],
          Resource: interpolate`${logs.arn}:*`,
        },
      ],
    }),
  });
  const check = new LambdaFunction(
    "site-check",
    {
      name,
      role: role.arn,
      runtime: "nodejs24.x",
      architectures: ["arm64"],
      handler: "index.handler",
      code: new asset.AssetArchive({
        "index.js": new asset.StringAsset(bundle("site-check.ts")),
      }),
      memorySize: 128,
      // Both calls run at the same time, and each gives up after 10 seconds.
      timeout: 20,
      loggingConfig: { logFormat: "JSON", logGroup: logs.name },
      environment: { variables: { SITE_URL: site } },
    },
    { dependsOn: rights },
  );
  // A failed run is one error in its minute. A retry would add another to a later minute.
  const once = { maximumRetryAttempts: 0, maximumEventAgeInSeconds: 60 };
  new FunctionEventInvokeConfig("site-check", { functionName: check.name, ...once });

  const scheduler = appRole(stack, accountId, "site-check-schedule", "scheduler.amazonaws.com");
  const maySchedule = new RolePolicy("site-check-schedule", {
    role: scheduler.name,
    policy: jsonStringify({
      Version: "2012-10-17",
      Statement: [{ Effect: "Allow", Action: "lambda:InvokeFunction", Resource: check.arn }],
    }),
  });
  new Schedule(
    "site-check",
    {
      name,
      scheduleExpression: "rate(1 minute)",
      flexibleTimeWindow: { mode: "OFF" },
      target: { arn: check.arn, roleArn: scheduler.arn, input: "{}", retryPolicy: once },
    },
    { dependsOn: maySchedule },
  );

  const topic = new Topic("alerts", { name: `judokisa-${stack}-alerts` });
  // A topic's ID is its ARN. Use the ID, not `arn`: a topic whose creation stopped halfway is kept
  // in the state without `arn`, and then no preview gets past it (#1084). The ID is always there.
  new TopicSubscription(
    "alerts",
    // A secret, so that the address is encrypted in the state. Its owner confirms it once.
    { topic: topic.id, protocol: "email", endpoint: secret(receiver) },
    { additionalSecretOutputs: ["endpoint"] },
  );
  new MetricAlarm("site-down", {
    name: `judokisa-${stack}-site-down`,
    alarmDescription: `The check of the site has failed for ${String(FAILED_MINUTES)} minutes (${stack}).`,
    // Lambda's own numbers of the function, which cost nothing.
    namespace: "AWS/Lambda",
    metricName: "Errors",
    dimensions: { FunctionName: check.name },
    statistic: "Sum",
    period: 60,
    evaluationPeriods: FAILED_MINUTES,
    comparisonOperator: "GreaterThanOrEqualToThreshold",
    threshold: 1,
    // No number means that the check didn't run, which is no proof that the site is up.
    treatMissingData: "breaching",
    alarmActions: [topic.id],
    okActions: [topic.id],
  });
}
