import type { ResourceValidationPolicy } from "@pulumi/policy";

export const lambdaOutsideVpc: ResourceValidationPolicy = {
  name: "lambda-outside-vpc",
  description: "Functions run outside a VPC, because inside one they need a paid NAT Gateway.",
  enforcementLevel: "mandatory",
  validateResource({ type, name, props }, reportViolation) {
    if (type !== "aws:lambda/function:Function") return;
    // A capacity provider runs the function on servers in our own VPC.
    if (props.vpcConfig || props.capacityProviderConfig) {
      reportViolation(`${name} must not be attached to a VPC.`);
    }
  },
};
