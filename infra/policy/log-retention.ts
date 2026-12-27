import type {
  ReportViolation,
  ResourceValidationArgs,
  ResourceValidationPolicy,
} from "@pulumi/policy";

/** The retention periods CloudWatch accepts, up to 30 days. It refuses any other at deploy. */
const ACCEPTED_DAYS: readonly unknown[] = [1, 3, 5, 7, 14, 30];

export const logRetention = {
  name: "log-retention",
  description: "CloudWatch log groups must have retention of at most 30 days.",
  enforcementLevel: "mandatory",
  validateResource(
    resource: Pick<ResourceValidationArgs, "type" | "name" | "props">,
    reportViolation: ReportViolation,
  ) {
    if (resource.type !== "aws:cloudwatch/logGroup:LogGroup") return;

    const days: unknown = resource.props.retentionInDays;
    if (!ACCEPTED_DAYS.includes(days)) {
      reportViolation(
        `${resource.name} must declare a log retention of 1, 3, 5, 7, 14 or 30 days.`,
      );
    }
  },
} satisfies ResourceValidationPolicy;
