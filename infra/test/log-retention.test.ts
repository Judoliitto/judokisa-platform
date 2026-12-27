import assert from "node:assert/strict";
import { test } from "node:test";
import { logRetention } from "../policy/log-retention.ts";

const cases: { label: string; props: Record<string, unknown>; violates: boolean }[] = [
  { label: "allows 30 days", props: { retentionInDays: 30 }, violates: false },
  { label: "rejects missing retention", props: {}, violates: true },
  { label: "rejects unlimited retention", props: { retentionInDays: 0 }, violates: true },
  { label: "rejects retention above 30 days", props: { retentionInDays: 60 }, violates: true },
];

for (const { label, props, violates } of cases) {
  test(`log retention policy ${label}`, () => {
    const violations: string[] = [];
    logRetention.validateResource(
      { type: "aws:cloudwatch/logGroup:LogGroup", name: "example-logs", props },
      (message) => violations.push(message),
    );
    assert.deepEqual(
      violations,
      violates ? ["example-logs must declare log retention between 1 and 30 days."] : [],
    );
  });
}
