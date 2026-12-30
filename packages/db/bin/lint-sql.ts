// `pnpm sql-lint` (part of `pnpm check`): the SQL subset lint for packages/db/migrations and for
// the SQL in application code (operations.md §6, ADR-0003). Tests are left out: some of them
// need what only PostgreSQL has.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { lintSource } from "./sql-lint-source.ts";
import { lintMigrationFiles } from "../src/sql-lint.ts";

const folder = join(import.meta.dirname, "..", "migrations");
const names = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
const files = await Promise.all(
  names.map(async (name) => ({ name, sql: await readFile(join(folder, name), "utf8") })),
);

const root = join(import.meta.dirname, "..", "..", "..");
const sources: string[] = [];
for (const workspace of ["apps", "packages"]) {
  for (const name of await readdir(join(root, workspace))) {
    for (const part of ["src", "bin"]) {
      const directory = `${workspace}/${name}/${part}`;
      const entries = await readdir(join(root, directory), { recursive: true }).catch(
        (error: unknown) => {
          const { code } = error as NodeJS.ErrnoException;
          if (code === "ENOENT" || code === "ENOTDIR") return [];
          throw error;
        },
      );
      for (const entry of entries) {
        if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$|(^|\/)test\//.test(entry)) {
          sources.push(`${directory}/${entry}`);
        }
      }
    }
  }
}

const issues = lintMigrationFiles(files).map((issue) => ({
  ...issue,
  file: `packages/db/migrations/${issue.file}`,
}));
for (const file of sources.sort()) {
  const found = lintSource(file, await readFile(join(root, file), "utf8"));
  issues.push(...found.map((issue) => ({ file, ...issue })));
}
for (const issue of issues) {
  console.error(`${issue.file}:${String(issue.line)}  ${issue.rule}  ${issue.message}`);
}
if (issues.length > 0) {
  console.error(`\n✗ SQL subset lint: ${String(issues.length)} problems (ADR-0003)`);
  process.exitCode = 1;
} else {
  console.log(
    `✓ SQL subset lint: ${String(files.length)} migrations and ` +
      `${String(sources.length)} source files follow ADR-0003`,
  );
}
