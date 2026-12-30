import type {
  ReportViolation,
  ResourceValidationArgs,
  ResourceValidationPolicy,
} from "@pulumi/policy";

/** A trial's cluster says in its name that it can go, such as "throwaway-trial". */
const isThrowaway = (tags: unknown) =>
  typeof tags === "object" &&
  tags !== null &&
  "Name" in tags &&
  typeof tags.Name === "string" &&
  tags.Name.startsWith("throwaway-");

export const protectedDatabase = {
  name: "protected-database",
  description: "A deploy can't delete or replace a database, unless it is named throwaway-.",
  enforcementLevel: "mandatory",
  validateResource(
    resource: Pick<ResourceValidationArgs, "type" | "name" | "props"> & {
      opts: Pick<ResourceValidationArgs["opts"], "protect">;
    },
    reportViolation: ReportViolation,
  ) {
    if (resource.type !== "aws:dsql/cluster:Cluster" || isThrowaway(resource.props.tags)) return;

    if (resource.props.deletionProtectionEnabled !== true) {
      reportViolation(`${resource.name} must have deletionProtectionEnabled.`);
    }
    if (resource.props.forceDestroy === true) {
      reportViolation(`${resource.name} must not have forceDestroy, which skips the protection.`);
    }
    if (!resource.opts.protect) {
      reportViolation(`${resource.name} must have Pulumi's protect option.`);
    }
  },
} satisfies ResourceValidationPolicy;
