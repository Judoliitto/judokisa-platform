import type { ResourceValidationPolicy } from "@pulumi/policy";

/** IAM accepts one value without the array around it. */
function list(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

/** An action that doesn't name one service, such as "*" or "*:Get*". "s3:*" names one. */
function isEveryAction(action: unknown): boolean {
  if (typeof action !== "string") return true;
  const [service] = action.split(":");
  return !service || /[*?]/.test(service);
}

/** An ARN that doesn't name one service. AWS fills the missing parts of a short ARN with "*". */
function isEveryResource(resource: unknown): boolean {
  if (typeof resource !== "string") return true;
  const service = resource.split(":")[2];
  return !service || /[*?]/.test(service);
}

/** What is wrong with a policy document. What can't be read is refused, not let through. */
function problems(document: unknown): string[] {
  let policy = document;
  if (typeof policy === "string") {
    try {
      policy = JSON.parse(policy);
    } catch {
      policy = undefined;
    }
  }
  const statements = list((policy as { Statement?: unknown } | null | undefined)?.Statement);
  if (statements.length === 0) return ["must have an IAM policy with statements in JSON"];

  const found = new Set<string>();
  for (const statement of statements as Record<string, unknown>[]) {
    if (statement.Effect === "Deny") continue;
    // NotAction and NotResource allow everything else, so Action and Resource are required.
    const actions = list(statement.Action);
    if (actions.length === 0 || actions.some(isEveryAction)) {
      found.add("must not allow every action");
    }
    const resources = list(statement.Resource);
    if (resources.length === 0 || resources.some(isEveryResource)) {
      found.add("must not allow access to every resource");
    }
  }
  return [...found];
}

export const limitedPermissions: ResourceValidationPolicy = {
  name: "limited-permissions",
  description: "IAM permissions name their actions and resources.",
  enforcementLevel: "mandatory",
  validateResource({ type, name, props }, reportViolation) {
    if (!type.startsWith("aws:iam/")) return;

    // By property, not by type: roles, users, groups and managed policies all use the same names.
    const inline = list(props.inlinePolicies) as { policy?: unknown }[];
    const documents = [props.policy as unknown, ...inline.map(({ policy }) => policy)];
    for (const document of documents) {
      if (document === undefined || document === null) continue;
      for (const problem of problems(document)) reportViolation(`${name} ${problem}.`);
    }

    // The pack can't read AWS's own policies, and most of them allow access to every resource.
    const attached = [props.policyArn, props.policyArns, props.managedPolicyArns].flatMap(list);
    if (attached.some((arn) => /^arn:[^:]*:iam::aws:policy\//.test(String(arn)))) {
      reportViolation(`${name} must not use a policy made by AWS. Write the permissions out.`);
    }
  },
};
