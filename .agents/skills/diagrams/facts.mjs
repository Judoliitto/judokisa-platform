// Prints what an architecture map needs to know, so that nobody has to read the code to find it:
//   node .agents/skills/diagrams/facts.mjs app|infra
// First what changed since the map was last edited, then the parts and how they are connected.
// It finds names and imports by their text, so it can miss something written in an unusual way.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\n")
    .filter(Boolean);
process.chdir(git("rev-parse", "--show-toplevel")[0]);

const maps = {
  app: {
    file: "apps/README.md",
    // Files that decide what runs and how it is wired. A change in any other file changes the map
    // only if it adds or removes a folder.
    wiring:
      /^(compose\.yaml|(apps|packages)\/[^/]+\/package\.json|apps\/api\/src\/(main|app|config|principal)\.ts|apps\/api\/src\/(jobs\/index|storage\/[^/]+|notifications\/adapters\/[^/]+)\.ts|apps\/web\/src\/lib\/(api|api\.server|config\.server)\.ts|tools\/dev\/dev\.mjs)$/,
    folders: /^(apps\/api\/src\/[^/]+|packages\/[^/]+|apps\/[^/]+)\//,
  },
  infra: {
    file: "infra/README.md",
    wiring:
      /^(infra\/(src|functions)\/|infra\/bootstrap\/account\.yaml|\.github\/workflows\/deploy-)/,
    folders: /^(infra\/[^/]+)\//,
  },
};

const name = process.argv[2];
const map = maps[name];
if (!map) {
  console.error("Usage: node .agents/skills/diagrams/facts.mjs app|infra");
  process.exit(2);
}
const read = (path) => readFileSync(path, "utf8");
const print = (title, lines) =>
  console.log(
    `\n${title}\n${lines.length ? lines.map((line) => `  ${line}`).join("\n") : "  none"}`,
  );
const isTest = (path) => /\.test\.ts$|\/test\//.test(path);
const files = git("ls-files", "--cached", "--others", "--exclude-standard").filter((path) =>
  existsSync(path),
);
const foldersOf = (paths) =>
  new Set(paths.map((path) => map.folders.exec(path)?.[1]).filter((folder) => folder));

const text = existsSync(map.file) ? read(map.file) : "";
const base = git("log", "-1", "--format=%H", "--", map.file)[0];
if (!base) {
  console.log(`${map.file} has never been committed: draw the whole map.`);
} else {
  const before = foldersOf(git("ls-tree", "-r", "--name-only", base));
  const now = foldersOf(files);
  print(`CHANGED since ${map.file} was last edited (${base.slice(0, 9)})`, [
    ...[...now].filter((folder) => !before.has(folder)).map((folder) => `new folder ${folder}`),
    ...[...before].filter((folder) => !now.has(folder)).map((folder) => `removed folder ${folder}`),
    ...git("diff", "--name-status", base).filter((line) => {
      const path = line.split("\t").at(-1);
      return map.wiring.test(path) && !isTest(path);
    }),
  ]);
}

const missing = (names) => names.filter((part) => !text.includes(part));

if (name === "app") {
  const packages = files
    .filter((path) => /^(apps|packages)\/[^/]+\/package\.json$/.test(path))
    .map((path) => {
      const { dependencies = {} } = JSON.parse(read(path));
      const ours = Object.keys(dependencies)
        .filter((dependency) => dependency.startsWith("@judokisa/"))
        .map((dependency) => dependency.slice("@judokisa/".length));
      return { folder: dirname(path), ours };
    });

  const src = "apps/api/src/";
  const moduleOf = (path) => /^apps\/api\/src\/([^/]+)\//.exec(path)?.[1];
  const imports = new Map();
  const modules = new Set();
  for (const path of files) {
    const from = path.endsWith(".ts") && !isTest(path) ? moduleOf(path) : undefined;
    if (!from) continue;
    modules.add(from);
    for (const [, target] of read(path).matchAll(/from "(\.[^"]+)"/g)) {
      const to = moduleOf(join(dirname(path), target));
      if (!to || to === from) continue;
      const targets = imports.get(from) ?? new Map();
      targets.set(to, (targets.get(to) ?? 0) + 1);
      imports.set(from, targets);
    }
  }
  const shown = [...modules].filter((module) => module !== "routes");
  print("NOT IN THE MAP", [
    ...missing(shown.map((module) => `api/src/${module}`)),
    ...missing(packages.map(({ folder }) => relative("apps", folder))),
  ]);
  print(
    "APPS AND PACKAGES (what each uses)",
    packages.map(({ folder, ours }) => `${folder}: ${ours.join(", ") || "-"}`),
  );
  print(
    `API MODULES in ${src} (imports from other modules)`,
    [...modules].map((module) => {
      const targets = [...(imports.get(module) ?? [])].sort((a, b) => b[1] - a[1]);
      return `${module}: ${targets.map(([to, count]) => `${to} ${count}`).join(", ") || "-"}`;
    }),
  );
  print(
    "CONTAINERS in compose.yaml",
    [...read("compose.yaml").matchAll(/^ {4}image: (\S+)/gm)].map(([, image]) => image),
  );
  print(
    "START FILES",
    files.filter((path) => /^apps\/[^/]+\/(src\/main\.ts|bin\/[^/]+)$/.test(path)),
  );
} else {
  // Builds the staging stack with mocks, as infra/test/stack.test.ts does. Nothing reaches AWS.
  const { runtime } = createRequire(resolve("infra/package.json"))("@pulumi/pulumi");
  process.env.AWS_ACCOUNT_ID = "000000000000";
  process.env.COST_ALERT_EMAIL = "alerts@example.com";
  const resources = [];
  await runtime.setMocks(
    {
      newResource({ type, name: id, inputs }) {
        resources.push({ type: type.split(":").at(-1), id, inputs });
        const state = {
          arn: `${type.split(":").at(-1)} ${id}`,
          identifier: id,
          region: "eu-north-1",
          // The website reads these addresses of other resources.
          executionArn: `execution:${id}`,
          invokeUrl: `https://${id}.gateway.test/`,
          domainName: `${id}.cloudfront.test`,
          bucketRegionalDomainName: `${id}.s3.test`,
        };
        return { id, state: { ...state, ...inputs } };
      },
      call: ({ token }) => {
        throw new Error(`No fixture for the provider call ${token}.`);
      },
    },
    "judokisa",
    "staging",
  );
  await import(pathToFileURL(resolve("infra/src/index.ts")).href);
  await runtime.disconnect();

  const drawn = resources.filter(({ type }) => !["Role", "RolePolicy", "Stack"].includes(type));
  print(
    "NOT IN THE MAP (by name; a resource may be in a group under another name)",
    missing(drawn.map(({ id }) => id)),
  );
  const list = (value) => [value].flat().join(" + ");
  print(
    "RESOURCES on staging",
    drawn.map(({ type, id, inputs }) => {
      const role = inputs.role ? `, runs as ${inputs.role}` : "";
      return `${type} ${id}${inputs.name ? ` (${inputs.name})` : ""}${role}`;
    }),
  );
  print(
    "RIGHTS of the roles",
    resources
      .filter(({ inputs }) => inputs.policy)
      .flatMap(({ type, id, inputs }) =>
        [JSON.parse(inputs.policy).Statement]
          .flat()
          .map(
            ({ Effect, Action, Resource }) =>
              `${type} ${id}: ${Effect} ${list(Action)} on ${list(Resource)}`,
          ),
      ),
  );
  const workflow = ".github/workflows/deploy-staging.yml";
  print(
    `JOBS in ${workflow}`,
    read(workflow)
      .split("\n")
      .filter((line) =>
        /^ {4}(name|environment|needs):|role-to-assume:|^ {10}pulumi (up|preview|destroy|stack init)|run: functions/.test(
          line,
        ),
      )
      .map((line) => line.trim()),
  );
}
