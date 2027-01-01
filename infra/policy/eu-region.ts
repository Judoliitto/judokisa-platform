import type { ResourceValidationPolicy } from "@pulumi/policy";

/** The AWS regions in EU countries. London (eu-west-2) and Zurich (eu-central-2) are not. */
const EU_REGIONS: readonly unknown[] = [
  "eu-central-1", // Frankfurt
  "eu-north-1", // Stockholm
  "eu-south-1", // Milan
  "eu-south-2", // Spain
  "eu-west-1", // Ireland
  "eu-west-3", // Paris
];

/**
 * The one exception: Route 53 publishes the numbers of its health checks only in us-east-1, so
 * their alarms and the alarms' email list are there (#1084). The list keeps the receiver's address
 * there (privacy-and-data.md §9).
 */
const OUTSIDE_EU: Record<string, (props: Record<string, unknown>) => boolean> = {
  "aws:cloudwatch/metricAlarm:MetricAlarm": (props) => props["namespace"] === "AWS/Route53",
  "aws:sns/topic:Topic": (props) => String(props["name"]).startsWith("judokisa-"),
  "aws:sns/topicSubscription:TopicSubscription": (props) => props["protocol"] === "email",
};

export const euRegion: ResourceValidationPolicy = {
  name: "eu-region",
  description: "Every AWS resource is in a region inside the EU, except the site's alarms.",
  enforcementLevel: "mandatory",
  validateResource({ type, name, props, provider }, reportViolation) {
    if (!type.startsWith("aws:")) return;
    // A resource can have a region of its own. Otherwise it gets the provider's.
    const region: unknown = props.region ?? provider?.props.region;
    const excepted = region === "us-east-1" && OUTSIDE_EU[type]?.(props) === true;
    if (!EU_REGIONS.includes(region) && !excepted) {
      reportViolation(`${name} must be in an EU region, not in ${String(region)}.`);
    }
  },
};
