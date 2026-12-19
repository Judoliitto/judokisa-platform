// Generates src/permissions.generated.ts from the permission matrix (specs/permissions.yaml).
// The runtime reads the generated module, never the YAML, so the deployed API does not
// depend on the specs folder. `--check` fails if the committed file is out of date, so CI
// catches a permission change without a regenerated layer (authorization.md §11).
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { parse } from "yaml";

const matrix = new URL("../../../specs/permissions.yaml", import.meta.url);
const target = fileURLToPath(new URL("../src/permissions.generated.ts", import.meta.url));

const SCOPES = ["all", "own", "self", "club", "competition"];
const STATUSES = ["active", "on_hold", "legacy"];
const KINDS = ["baseline", "attribute", "federation", "competition", "club"];

function fail(message) {
  console.error(`specs/permissions.yaml: ${message}`);
  process.exit(1);
}

const data = parse(await readFile(matrix, "utf8"));

const roles = {};
for (const [id, role] of Object.entries(data.roles ?? {})) {
  if (!KINDS.includes(role.kind)) fail(`role ${id} has unknown kind ${role.kind}`);
  roles[id] = { kind: role.kind, inherits: role.inherits ?? [] };
}
for (const [id, role] of Object.entries(roles)) {
  for (const parent of role.inherits)
    if (!roles[parent]) fail(`role ${id} inherits unknown ${parent}`);
}

const actions = {};
for (const action of data.actions ?? []) {
  const id = action.id;
  if (!/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(id))
    fail(`action id ${id} is not <resource>.<verb>`);
  if (actions[id]) fail(`action ${id} is listed twice`);
  const status = action.status ?? "active";
  if (!STATUSES.includes(status)) fail(`action ${id} has unknown status ${status}`);
  const grants = {};
  for (const [role, scope] of Object.entries(action.grants ?? {})) {
    if (!roles[role]) fail(`action ${id} grants unknown role ${role}`);
    if (!SCOPES.includes(scope)) fail(`action ${id} grants unknown scope ${scope} to ${role}`);
    if (scope === "competition" && roles[role].kind !== "competition") {
      fail(`action ${id}: scope competition is only valid on competition roles, not ${role}`);
    }
    grants[role] = scope;
  }
  const open = (action.open ?? []).map((entry) => {
    if (!roles[entry.role]) fail(`action ${id} has an open cell for unknown role ${entry.role}`);
    return entry.role;
  });
  actions[id] = { status, grants, open, conditions: (action.conditions ?? []).length > 0 };
}

const header =
  "// Generated from specs/permissions.yaml by scripts/generate.mjs. Do not edit;\n" +
  "// run `pnpm --filter @judokisa/authz generate` after changing the matrix.\n\n";

const body =
  `export const roles = ${JSON.stringify(roles)} as const;\n\n` +
  `export const actions = ${JSON.stringify(actions)} as const;\n`;

const source = await format(header + body, {
  ...(await resolveConfig(target)),
  filepath: target,
});

if (process.argv.includes("--check")) {
  const current = await readFile(target, "utf8").catch(() => "");
  if (current !== source) {
    console.error(
      "packages/authz/src/permissions.generated.ts is out of date with specs/permissions.yaml.\n" +
        "Run: pnpm --filter @judokisa/authz generate",
    );
    process.exit(1);
  }
} else {
  await writeFile(target, source);
  console.log("Wrote packages/authz/src/permissions.generated.ts");
}
