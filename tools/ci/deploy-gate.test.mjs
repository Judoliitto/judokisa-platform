import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decide } from "./deploy-gate.mjs";

const green = [
  { name: "check", conclusion: "success" },
  { name: "bootstrap", conclusion: "success" },
  { name: "Browser tests", conclusion: "skipped" },
];
const ready = (input) =>
  decide({
    manual: false,
    commit: "a",
    newest: "a",
    checks: green,
    changed: ["infra/src/logging.ts"],
    ...input,
  }).ready;

describe("the deploy gate", () => {
  it("deploys a checked commit with changed code", () => assert.ok(ready({})));
  it("deploys when there is no earlier deploy", () => assert.ok(ready({ changed: undefined })));
  it("deploys mixed changes", () =>
    assert.ok(ready({ changed: ["specs/a.md", "apps/api/src/app.ts"] })));
  it("skips documentation", () => assert.ok(!ready({ changed: ["specs/a.md", "README.md"] })));
  it("skips a commit that is already deployed", () => assert.ok(!ready({ changed: [] })));
  it("deploys the same commit again by hand", () =>
    assert.ok(ready({ manual: true, changed: [] })));
  for (const manual of [false, true]) {
    const how = manual ? "by hand" : "after a merge";
    it(`refuses an older commit ${how}`, () => assert.ok(!ready({ manual, newest: "b" })));
    it(`refuses a missing check ${how}`, () =>
      assert.ok(!ready({ manual, checks: green.slice(0, 1) })));
    for (const conclusion of [null, "failure", "cancelled", "skipped"])
      it(`refuses the conclusion ${String(conclusion)} ${how}`, () =>
        assert.ok(!ready({ manual, checks: [...green, { name: "check", conclusion }] })));
  }
});
