import assert from "node:assert/strict";
import type {
  PolicyResource,
  PolicyResourceOptions,
  ReportViolation,
  ResourceValidationArgs,
} from "@pulumi/policy";
import { policies } from "../../policy/policies.ts";

/** A resource as the engine describes it to a policy. */
export interface Declared {
  type: string;
  name: string;
  /** What our code says. */
  props: Record<string, unknown>;
  /** What is known after AWS has answered. The same as `props` when left out. */
  outputs?: Record<string, unknown>;
  urn?: string;
  protect?: boolean;
  /** The region of its provider. */
  providerRegion?: string | undefined;
  /** The URNs that each property refers to. */
  refersTo?: Record<string, string[]>;
  /** The URNs of everything that must be ready before it. */
  dependsOn?: string[];
}

/** Runs every rule of the pack as a preview does, and returns what they report. */
export async function violations(declared: Declared[]): Promise<string[]> {
  const found: string[] = [];
  const report: ReportViolation = (message) => found.push(message);

  const resources = declared.map((resource) => {
    const { type, name, props, protect = false, providerRegion = "eu-north-1" } = resource;
    return {
      type,
      name,
      props,
      urn: resource.urn ?? `${type}::${name}`,
      opts: { protect } as PolicyResourceOptions,
      provider: {
        type: "pulumi:providers:aws",
        name: "aws",
        urn: "aws",
        props: { region: providerRegion },
      },
    };
  });
  const inStack = resources.map((resource, index) => ({
    ...resource,
    props: declared[index]?.outputs ?? resource.props,
    propertyDependencies: Object.fromEntries(
      Object.entries(declared[index]?.refersTo ?? {}).map(([property, urns]) => [
        property,
        resources.filter(({ urn }) => urns.includes(urn)),
      ]),
    ),
  }));

  for (const policy of policies) {
    assert.equal(policy.enforcementLevel, "mandatory", policy.name);
    if ("validateStack" in policy) {
      const args = { resources: inStack as unknown as PolicyResource[] };
      await policy.validateStack(args as Parameters<typeof policy.validateStack>[0], report);
    } else {
      for (const validate of [policy.validateResource ?? []].flat()) {
        for (const resource of resources)
          await validate(resource as unknown as ResourceValidationArgs, report);
      }
    }
  }
  return found;
}
