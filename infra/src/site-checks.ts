import { MetricAlarm } from "@pulumi/aws/cloudwatch/metricAlarm.js";
import { Provider } from "@pulumi/aws/provider.js";
import { HealthCheck } from "@pulumi/aws/route53/healthCheck.js";
import { Topic } from "@pulumi/aws/sns/topic.js";
import { TopicSubscription } from "@pulumi/aws/sns/topicSubscription.js";
import { type Output, secret } from "@pulumi/pulumi";

/** Where Route 53 publishes the numbers of its health checks, so the alarms must be there. */
const ALARM_REGION = "us-east-1";

/** Where the checkers call from: the fewest regions that Route 53 allows, to keep the cost down. */
const CHECKER_REGIONS = ["eu-west-1", "us-east-1", "ap-southeast-1"];

const host = (address: Output<string>) => address.apply((url) => new URL(url).host);

/**
 * Calls the site from outside, and sends an email when it has been down for 3 minutes, and another
 * when it answers again (operations.md §3 and §7). The calls also keep the functions awake.
 */
export function createSiteChecks(
  stack: string,
  addresses: {
    /** The website's own address, not CloudFront's, which would answer with an old page. */
    pages: Output<string>;
    /** CloudFront's address. */
    site: Output<string>;
  },
  receiver: string,
): void {
  const provider = new Provider("alarms", { region: ALARM_REGION });
  const inAlarmRegion = { provider };
  const topic = new Topic("alerts", { name: `judokisa-${stack}-alerts` }, inAlarmRegion);
  new TopicSubscription(
    "alerts",
    // A secret, so that the address is encrypted in the state. Its owner confirms it once.
    { topic: topic.arn, protocol: "email", endpoint: secret(receiver) },
    { ...inAlarmRegion, additionalSecretOutputs: ["endpoint"] },
  );

  const check = (use: string, address: Output<string>, resourcePath: string) => {
    const healthCheck = new HealthCheck(use, {
      type: "HTTPS",
      fqdn: host(address),
      port: 443,
      resourcePath,
      enableSni: true,
      requestInterval: 30,
      failureThreshold: 3,
      regions: CHECKER_REGIONS,
      tags: { Name: `judokisa-${stack}-${use}` },
    });
    new MetricAlarm(
      use,
      {
        name: `judokisa-${stack}-${use}-down`,
        alarmDescription: `The check of ${resourcePath} has failed for 3 minutes (${stack}).`,
        namespace: "AWS/Route53",
        metricName: "HealthCheckStatus",
        dimensions: { HealthCheckId: healthCheck.id },
        statistic: "Minimum",
        period: 60,
        evaluationPeriods: 3,
        comparisonOperator: "LessThanThreshold",
        threshold: 1,
        // A check that reports nothing is no proof that the site is up.
        treatMissingData: "breaching",
        alarmActions: [topic.arn],
        okActions: [topic.arn],
      },
      inAlarmRegion,
    );
  };
  // The calendar with its past list reads the API twice at once, so two copies of it stay awake.
  check("site", addresses.pages, "/?menneet=1");
  // Never cached, and answers 503 when the database doesn't (BR-OPS-015).
  check("health", addresses.site, "/api/v1/health");
}
