import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { findProblems } from "../licence-policy.mjs";

const agreed = JSON.parse(
  readFileSync(new URL("../licence-exceptions.json", import.meta.url), "utf8"),
);

/** The problems when `name` is installed under `licence` in the given tiers. */
const check = ({ name = "example", licence = "CC-BY-3.0", tiers, exceptions = {}, patched = [] }) =>
  findProblems({
    listed: Object.fromEntries(
      ["prod", "dev"].map((tier) => [
        tier,
        tiers.includes(tier) ? { [licence]: [{ name, versions: ["1.0.0"] }] } : {},
      ]),
    ),
    exceptions,
    patched: new Set(patched),
  });

const except = (...tiers) => ({ example: { tiers, reason: "Agreed for this test." } });

describe("BR-DEV-011: a licence exception applies only in the tier it was agreed for", () => {
  const spdx = (tiers) => check({ name: "spdx-exceptions", tiers, exceptions: agreed });

  it("allows spdx-exceptions in development tooling", () => {
    assert.deepEqual(spdx(["dev"]), []);
  });
  it("fails when shipped code depends on spdx-exceptions", () => {
    assert.match(spdx(["prod"]).join("\n"), /^spdx-exceptions@1\.0\.0: CC-BY-3\.0 \(shipped/);
  });
  it("still fails the shipped copy when the package is in both tiers", () => {
    const problems = spdx(["prod", "dev"]);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /shipped code/);
  });

  it("allows a shipped package excepted for shipped code", () => {
    assert.deepEqual(check({ tiers: ["prod"], exceptions: except("prod") }), []);
  });
  it("does not carry a shipped-code exception over to development tools", () => {
    const exceptions = except("prod");
    assert.equal(check({ licence: "BUSL-1.1", tiers: ["dev"], exceptions }).length, 1);
  });
  it("allows both tiers when the exception lists both", () => {
    assert.deepEqual(check({ tiers: ["prod", "dev"], exceptions: except("prod", "dev") }), []);
  });

  const patchedWeakCopyleft = (tier) =>
    check({
      licence: "MPL-2.0",
      tiers: ["prod"],
      exceptions: except(tier),
      patched: ["example"],
    });
  it("lets only a shipped-code exception allow a patched weak-copyleft package", () => {
    assert.deepEqual(patchedWeakCopyleft("prod"), []);
    assert.match(patchedWeakCopyleft("dev").join("\n"), /has a pnpm patch/);
  });

  for (const [what, entry] of [
    ["a bare reason", "Agreed."],
    ["no tiers", { reason: "Agreed." }],
    ["an empty tier list", { tiers: [], reason: "Agreed." }],
    ["an unknown tier", { tiers: ["development"], reason: "Agreed." }],
    ["no reason", { tiers: ["dev"] }],
  ])
    it(`fails on an entry with ${what} and excepts nothing`, () => {
      const problems = check({ tiers: ["dev"], exceptions: { example: entry } });
      assert.equal(problems.length, 2);
      assert.match(problems[0], /licence-exceptions\.json/);
    });
});
