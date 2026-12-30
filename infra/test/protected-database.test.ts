import assert from "node:assert/strict";
import { test } from "node:test";
import { protectedDatabase } from "../policy/protected-database.ts";

const kept = { deletionProtectionEnabled: true, tags: { Name: "judokisa-staging" } };
const cases: {
  label: string;
  props: Record<string, unknown>;
  protect: boolean;
  violations: string[];
}[] = [
  { label: "allows a database with both locks", props: kept, protect: true, violations: [] },
  {
    label: "rejects a database without AWS's lock",
    props: { ...kept, deletionProtectionEnabled: false },
    protect: true,
    violations: ["database must have deletionProtectionEnabled."],
  },
  {
    label: "rejects a database without Pulumi's lock",
    props: kept,
    protect: false,
    violations: ["database must have Pulumi's protect option."],
  },
  {
    label: "rejects a way around the lock",
    props: { ...kept, forceDestroy: true },
    protect: true,
    violations: ["database must not have forceDestroy, which skips the protection."],
  },
  {
    label: "rejects a database with no settings",
    props: {},
    protect: false,
    violations: [
      "database must have deletionProtectionEnabled.",
      "database must have Pulumi's protect option.",
    ],
  },
  {
    label: "allows a throwaway database without locks",
    props: { deletionProtectionEnabled: false, tags: { Name: "throwaway-trial" } },
    protect: false,
    violations: [],
  },
];

for (const { label, props, protect, violations } of cases) {
  test(`protected database policy ${label}`, () => {
    const found: string[] = [];
    protectedDatabase.validateResource(
      { type: "aws:dsql/cluster:Cluster", name: "database", props, opts: { protect } },
      (message) => found.push(message),
    );
    assert.deepEqual(found, violations);
  });
}
