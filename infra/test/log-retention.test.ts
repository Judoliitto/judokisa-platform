import assert from "node:assert/strict";
import { test } from "node:test";
import { logRetention } from "../policy/log-retention.ts";

const cases: { label: string; props: Record<string, unknown>; violates: boolean }[] = [
  ...[1, 3, 5, 7, 14, 30].map((days) => ({
    label: `allows ${String(days)} days`,
    props: { retentionInDays: days },
    violates: false,
  })),
  ...[2, 10, 29].map((days) => ({
    label: `rejects ${String(days)} days, which CloudWatch doesn't accept`,
    props: { retentionInDays: days },
    violates: true,
  })),
  { label: "rejects missing retention", props: {}, violates: true },
  { label: "rejects unlimited retention", props: { retentionInDays: 0 }, violates: true },
  { label: "rejects retention above 30 days", props: { retentionInDays: 60 }, violates: true },
];

for (const { label, props, violates } of cases) {
  test(`AC-PRV-007: log retention policy ${label}`, () => {
    const violations: string[] = [];
    logRetention.validateResource(
      { type: "aws:cloudwatch/logGroup:LogGroup", name: "example-logs", props },
      (message) => violations.push(message),
    );
    assert.deepEqual(
      violations,
      violates ? ["example-logs must declare a log retention of 1, 3, 5, 7, 14 or 30 days."] : [],
    );
  });
}
