// Licence check for every installed dependency, in two tiers.
// Policy: specs/developer-experience.md §5.7 (BR-DEV-011, BR-DEV-012).
//
// - Shipped code ("dependencies" of any workspace package): permissive licences,
//   and weak copyleft used unmodified.
// - Development tools ("devDependencies"): additionally any OSI-approved licence,
//   because they are never distributed.
// Anything else fails unless tools/licence-exceptions.json records an agreed reason.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import spdx from "spdx-license-list";

const POLICY = "specs/developer-experience.md §5.7";

/** Licences that may ship, by category. Add an ID here only if it fits its category. */
const PERMISSIVE = [
  "MIT",
  "MIT-0",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "Apache-2.0",
  "BlueOak-1.0.0",
  "CC0-1.0",
  "Unlicense",
  "Python-2.0",
  "PSF-2.0",
  "Zlib",
  "CC-BY-4.0",
  "OFL-1.1",
];
/** Weak copyleft: may ship only unmodified (no pnpm patch). */
const WEAK_COPYLEFT = [
  "MPL-2.0",
  "LGPL-2.1",
  "LGPL-2.1-only",
  "LGPL-2.1-or-later",
  "LGPL-3.0",
  "LGPL-3.0-only",
  "LGPL-3.0-or-later",
  "EPL-2.0",
  "Artistic-2.0",
];

const shippable = new Set([...PERMISSIVE, ...WEAK_COPYLEFT]);
const weakCopyleft = new Set(WEAK_COPYLEFT);

/** Normalises one SPDX licence ID: drops "+" and any "WITH <exception>". */
function normalise(id) {
  return id
    .replace(/\s+WITH\s+.*$/, "")
    .replace(/\+$/, "")
    .trim();
}

const RULES = {
  prod: (id) => shippable.has(id),
  dev: (id) => shippable.has(id) || spdx[id]?.osiApproved === true,
};

/** True when an SPDX expression is satisfied under a tier's rule. */
function satisfies(expression, rule) {
  const expr = expression.replace(/[()]/g, " ").trim();
  if (expr.includes(" OR ")) return expr.split(" OR ").some((part) => satisfies(part, rule));
  if (expr.includes(" AND ")) return expr.split(" AND ").every((part) => satisfies(part, rule));
  return rule(normalise(expr));
}

/** True when every licence the expression needs is permissive (so patching is fine). */
function needsUnmodified(expression) {
  const ids = expression.replace(/[()]/g, " ").split(/\s+(?:AND|OR)\s+/);
  return (
    ids.some((id) => weakCopyleft.has(normalise(id))) &&
    !satisfies(expression, (id) => PERMISSIVE.includes(id))
  );
}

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
const patched = patchedPackages();
const problems = [];
let checked = 0;

for (const tier of ["prod", "dev"]) {
  for (const [licence, packages] of Object.entries(list(tier))) {
    for (const pkg of packages) {
      checked += 1;
      if (exceptions[pkg.name]) continue;
      const where = `${pkg.name}@${pkg.versions.join(", ")}: ${licence}`;
      if (!satisfies(licence, RULES[tier])) {
        problems.push(
          tier === "prod"
            ? `${where} (shipped code allows only permissive and weak-copyleft licences)`
            : `${where} (not an OSI-approved open-source licence)`,
        );
      } else if (tier === "prod" && patched.has(pkg.name) && needsUnmodified(licence)) {
        problems.push(`${where} (weak copyleft may ship only unmodified, but it has a pnpm patch)`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`Dependencies that break the licence policy (${POLICY}):`);
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(
    "Choose another package, move a dev-only tool to devDependencies, or raise it with the product owner.\n" +
      "An agreed exception goes in tools/licence-exceptions.json with its reason.",
  );
  process.exit(1);
}
console.log(`Licences: ${String(checked)} packages checked against ${POLICY}, all allowed.`);
