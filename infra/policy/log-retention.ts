import type {
  ReportViolation,
  ResourceValidationArgs,
  ResourceValidationPolicy,
} from "@pulumi/policy";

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
    if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 30) {
      reportViolation(`${resource.name} must declare log retention between 1 and 30 days.`);
    }
  },
} satisfies ResourceValidationPolicy;
