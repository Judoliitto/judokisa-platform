// The database commands behind the root scripts:
//   pnpm db:migrate   applies new migrations (on AWS the deploy does it: infra/functions/database.ts)
//   pnpm db:seed      loads packages/db/seed (refused in staging, where the deploy does it, and in production)
//   pnpm db:reset     drops the local tables, migrates and seeds (local only)
// The root scripts load .env.local; settings in the shell win. Output names files, steps and
// SQLSTATE codes only: never DATABASE_URL, row data or a database error's detail.
import { join } from "node:path";
import {
  createPool,
  createTransactionRunner,
  dropAllTables,
  environmentFrom,
  migrate,
  readSeedSources,
  seed,
  systemClock,
} from "../src/index.ts";

const packageRoot = join(import.meta.dirname, "..");
const repositoryRoot = join(packageRoot, "..", "..");
const migrationsFolder = join(packageRoot, "migrations");
const seedFolder = join(packageRoot, "seed");

const command = process.argv[2];
const env = process.env;

async function runMigrate(runner: ReturnType<typeof createTransactionRunner>) {
  const result = await migrate(runner, systemClock, migrationsFolder);
  console.log(
    result.applied.length === 0
      ? `  Database is up to date (${String(result.alreadyApplied)} migrations applied before)`
      : `  Applied ${result.applied.join(", ")}`,
  );
}

async function runSeed(runner: ReturnType<typeof createTransactionRunner>) {
  const environment = environmentFrom(env);
  if (environment === "staging" || environment === "production") {
    throw new Error(`Seed data is for local and preview stacks only, not ${environment}`);
  }
  const result = await seed(runner, seedFolder, await readSeedSources(repositoryRoot));
  console.log(
    result.files === 0
      ? "  Nothing to seed yet"
      : `  Seeded ${String(result.rows)} rows from ${String(result.files)} files (existing rows kept)`,
  );
}

async function main() {
  if (command !== "migrate" && command !== "seed" && command !== "reset") {
    console.error("Usage: node packages/db/bin/db.ts migrate|seed|reset");
    process.exitCode = 2;
    return;
  }
  const pool = createPool(env, 2);
  try {
    const runner = createTransactionRunner(pool);
    if (command === "reset") {
      const dropped = await dropAllTables(runner, env);
      console.log(`  Dropped ${String(dropped)} tables`);
      await runMigrate(runner);
      await runSeed(runner);
    } else if (command === "migrate") {
      await runMigrate(runner);
    } else {
      await runSeed(runner);
    }
  } finally {
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? ` [${String(error.code)}]`
      : "";
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`✗ db:${command ?? ""} failed${code}: ${message}`);
  process.exitCode = 1;
}
