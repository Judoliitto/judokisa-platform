// `pnpm sql-lint` (part of `pnpm check`): the SQL subset lint for packages/db/migrations
// (operations.md §6, ADR-0003).
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { lintMigrationFiles } from "../src/sql-lint.ts";

const folder = join(import.meta.dirname, "..", "migrations");
const names = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
const files = await Promise.all(
  names.map(async (name) => ({ name, sql: await readFile(join(folder, name), "utf8") })),
);
const issues = lintMigrationFiles(files);
for (const issue of issues) {
  console.error(
    `packages/db/migrations/${issue.file}:${String(issue.line)}  ${issue.rule}  ${issue.message}`,
  );
}
if (issues.length > 0) {
  console.error(`\n✗ SQL subset lint: ${String(issues.length)} problems (ADR-0003)`);
  process.exitCode = 1;
} else {
  console.log(`✓ SQL subset lint: ${String(files.length)} migrations follow ADR-0003`);
}
