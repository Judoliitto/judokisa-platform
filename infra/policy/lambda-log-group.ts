import type { ResourceValidationPolicy, StackValidationPolicy } from "@pulumi/policy";

const FUNCTION = "aws:lambda/function:Function";

/**
 * A function without a log group gets one from AWS, and that one never expires. This looks at what
 * our code says. The next rule can't: it sees what AWS answers, which a preview doesn't know yet.
 */
export const lambdaNamesLogGroup: ResourceValidationPolicy = {
  name: "lambda-names-log-group",
  description: "Each function names its log group.",
  enforcementLevel: "mandatory",
  validateResource({ type, name, props }, reportViolation) {
    if (type !== FUNCTION) return;
    const config = props.loggingConfig as { logGroup?: unknown } | undefined;
    if (!config?.logGroup) reportViolation(`${name} must name its log group in loggingConfig.`);
  },
};

/** AWS also makes a named log group that doesn't exist, so it must be ours: log-retention checks it. */
export const lambdaLogGroupDeclared: StackValidationPolicy = {
  name: "lambda-log-group-declared",
  description: "The log group of each function is declared in the same stack.",
  enforcementLevel: "mandatory",
  validateStack({ resources }, reportViolation) {
    const declared = new Set<unknown>(
      resources
        .filter(({ type }) => type === "aws:cloudwatch/logGroup:LogGroup")
        .map(({ props }) => props.name as unknown),
    );
    for (const { type, name, props, urn } of resources) {
      if (type !== FUNCTION) continue;
      const config = props.loggingConfig as { logGroup?: unknown } | undefined;
      if (!declared.has(config?.logGroup)) {
        reportViolation(`${name} must use a log group that is declared in this stack.`, urn);
      }
    }
  },
};
