// Licence check for every installed dependency, in two tiers.
// Policy: specs/developer-experience.md §5.7 (BR-DEV-011, BR-DEV-012).
//
// - Shipped code ("dependencies" of any workspace package): permissive licences,
//   and weak copyleft used unmodified.
// - Development tools ("devDependencies"): additionally any OSI-approved licence,
//   because they are never distributed.
// Anything else fails unless tools/licence-exceptions.json records an agreed exception
// for that tier. The rules are in tools/licence-policy.mjs.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { findProblems, POLICY } from "./licence-policy.mjs";

/** Package names that have a pnpm patch, from pnpm-workspace.yaml or package.json. */
function patchedPackages() {
  const names = new Set();
  const rootPackage = JSON.parse(readFileSync("package.json", "utf8"));
  for (const key of Object.keys(rootPackage.pnpm?.patchedDependencies ?? {})) names.add(key);
  if (existsSync("pnpm-workspace.yaml")) {
    const lines = readFileSync("pnpm-workspace.yaml", "utf8").split("\n");
    let inPatches = false;
    for (const line of lines) {
      if (/^patchedDependencies:/.test(line)) inPatches = true;
      else if (/^\S/.test(line)) inPatches = false;
      else if (inPatches) {
        const match = /^\s+["']?([^"':\s]+)["']?\s*:/.exec(line);
        if (match) names.add(match[1]);
      }
    }
  }
  // "name@version" or "@scope/name@version" -> name
  return new Set([...names].map((key) => key.replace(/(?!^)@[^@]*$/, "")));
}

function list(tier) {
  const args = [
    "licenses",
    "list",
    "--json",
    "--recursive",
    "--include-workspace-root",
    `--${tier}`,
  ];
  const output = execFileSync("pnpm", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(output.trim() || "{}");
}

const exceptions = JSON.parse(
  readFileSync(new URL("./licence-exceptions.json", import.meta.url), "utf8"),
);
const listed = { prod: list("prod"), dev: list("dev") };
const problems = findProblems({ listed, exceptions, patched: patchedPackages() });

if (problems.length > 0) {
  console.error(`Dependencies that break the licence policy (${POLICY}):`);
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(
    "Choose another package, move a dev-only tool to devDependencies, or raise it with the product owner.\n" +
      "An agreed exception goes in tools/licence-exceptions.json with its tiers and reason.",
  );
  process.exit(1);
}
const checked = Object.values(listed)
  .flatMap((licences) => Object.values(licences))
  .reduce((total, packages) => total + packages.length, 0);
console.log(`Licences: ${String(checked)} packages checked against ${POLICY}, all allowed.`);
