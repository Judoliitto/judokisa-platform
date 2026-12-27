// The licence policy that tools/check-licences.mjs applies.
// specs/developer-experience.md §5.7 (BR-DEV-011).
import spdx from "spdx-license-list";

export const POLICY = "specs/developer-experience.md §5.7";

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

/** The tiers, named after the pnpm flags that list them. */
const TIERS = ["prod", "dev"];

/** True when an entry in licence-exceptions.json has a reason and only known tiers. */
function isWellFormed(exception) {
  const { tiers, reason } = exception ?? {};
  return (
    Array.isArray(tiers) &&
    tiers.length > 0 &&
    tiers.every((tier) => TIERS.includes(tier)) &&
    typeof reason === "string" &&
    reason.trim() !== ""
  );
}

/**
 * What breaks the policy. `listed` holds `pnpm licenses list --json` output by tier, `exceptions`
 * the contents of licence-exceptions.json and `patched` the names of the patched packages.
 */
export function findProblems({ listed, exceptions, patched }) {
  const problems = Object.entries(exceptions)
    .filter(([, exception]) => !isWellFormed(exception))
    .map(
      ([name]) =>
        `${name}: its entry in tools/licence-exceptions.json needs "tiers" ("prod", "dev" or both) and a "reason"`,
    );
  /** An entry covers only the tiers it was agreed for. A malformed one covers nothing. */
  const excepted = (name, tier) =>
    Object.hasOwn(exceptions, name) &&
    isWellFormed(exceptions[name]) &&
    exceptions[name].tiers.includes(tier);

  for (const tier of TIERS) {
    for (const [licence, packages] of Object.entries(listed[tier])) {
      for (const pkg of packages) {
        if (excepted(pkg.name, tier)) continue;
        const where = `${pkg.name}@${pkg.versions.join(", ")}: ${licence}`;
        if (!satisfies(licence, RULES[tier])) {
          problems.push(
            tier === "prod"
              ? `${where} (shipped code allows only permissive and weak-copyleft licences)`
              : `${where} (not an OSI-approved open-source licence)`,
          );
        } else if (tier === "prod" && patched.has(pkg.name) && needsUnmodified(licence)) {
          problems.push(
            `${where} (weak copyleft may ship only unmodified, but it has a pnpm patch)`,
          );
        }
      }
    }
  }
  return problems;
}
