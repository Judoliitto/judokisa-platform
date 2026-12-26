// `pnpm results:import` (features/results-judoshiai-files.md BR-RES-031): imports a folder of
// result files into the local stack. bin/import-results.ts is the start file. Prints counts,
// codes and places in the files only: never a name, an ID or another value from them.
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  clockFromEnv,
  createPool,
  createTransactionRunner,
  forcedConflictsFromEnv,
  type Env,
  type Pool,
} from "@judokisa/db";
import { createLogger } from "@judokisa/log";
import type { Database } from "../route.ts";
import { checkResults, importResults, type ImportWarning } from "./import.ts";
import { readResultFiles, RESULT_FILE_NAMES } from "./read-files.ts";

const ACCEPT = "--accept-warnings";
const USAGE = `✗ Usage: pnpm results:import <competition ID or slug> <folder> [${ACCEPT}]`;

export interface LocalImportOptions {
  readonly args: readonly string[];
  readonly env: Env;
  /** Where a relative folder starts from. */
  readonly workingFolder: string;
  readonly print: (line: string) => void;
}

/** True for a database on this computer. A host in the parameters would win over the address's. */
export function isLocalDatabase(url: string | undefined): boolean {
  if (url === undefined || !URL.canParse(url)) return false;
  const { hostname, searchParams } = new URL(url);
  return (
    ["localhost", "127.0.0.1", "[::1]"].includes(hostname) &&
    !searchParams.has("host") &&
    !searchParams.has("hostaddr")
  );
}

/** Of the folder, only the files that are read. A missing one is left for the reader to report. */
async function readFolder(folder: string): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  for (const name of RESULT_FILE_NAMES) {
    try {
      files.set(name, await readFile(join(folder, name)));
    } catch (error) {
      if (codeOf(error) !== "ENOENT") throw error;
    }
  }
  return files;
}

const codeOf = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : null;

/** Each code with its count over all classes. */
function warningLines(warnings: readonly ImportWarning[]): string[] {
  const counts = new Map<string, number>();
  for (const { code, count } of warnings) counts.set(code, (counts.get(code) ?? 0) + count);
  return [...counts].map(([code, count]) => `  Warning ${code}: ${String(count)}`);
}

/** The exit code: 0 when the results are shown, 1 when they aren't, 2 when nothing was run. */
export async function runLocalImport(options: LocalImportOptions): Promise<0 | 1 | 2> {
  const { env, print } = options;
  // Compared directly: a missing setting must refuse, never count as local.
  if (env["JUDOKISA_ENV"] !== "local" || !isLocalDatabase(env["DATABASE_URL"])) {
    print(
      "✗ pnpm results:import runs only on the local stack: JUDOKISA_ENV must be `local` and " +
        "DATABASE_URL on this computer. See `pnpm bootstrap`.",
    );
    return 2;
  }
  const accept = options.args.includes(ACCEPT);
  const [competition, folder, ...others] = options.args.filter((arg) => arg !== ACCEPT);
  if (competition === undefined || folder === undefined || others.length > 0) {
    print(USAGE);
    return 2;
  }

  let db: Pool | undefined;
  try {
    db = createPool(env, 2);
    return await importFolder(db, { ...options, accept, competition, folder });
  } catch (error) {
    // The message could quote a value, so only the kind of error and its code are told.
    const kind = error instanceof Error ? error.name : "Error";
    print(`✗ The import failed: ${[kind, codeOf(error)].filter(Boolean).join(" ")}`);
    return 1;
  } finally {
    await db?.end();
  }
}

async function importFolder(
  db: Pool,
  options: LocalImportOptions & { accept: boolean; competition: string; folder: string },
): Promise<0 | 1> {
  const { accept, env, print } = options;
  const competitionId = await findCompetition(db, options.competition);
  const files = await readFolder(resolve(options.workingFolder, options.folder));
  const read = competitionId === null ? null : await readResultFiles(db, competitionId, files);
  if (competitionId === null || read === null) {
    print("✗ There is no such competition");
    return 1;
  }
  if (!read.ok) {
    print("✗ The files were refused:");
    for (const { code, file, field } of read.errors) {
      print(`  ${[code, file, field].filter((part) => part !== null).join(" ")}`);
    }
    return 1;
  }

  const received = { competitionId, results: read.results, warnings: read.warnings };
  const checked = await checkResults(db, received);
  if (checked === null) {
    print("✗ There is no such competition");
    return 1;
  }
  const { counts, warnings } = checked;
  print(
    `  Classes ${String(counts.classes)}, competitors ${String(counts.competitors)}, ` +
      `linked ${String(counts.linkedCompetitors)}, matches ${String(counts.matches)}, ` +
      `placements ${String(counts.placements)}`,
  );
  warningLines(warnings).forEach(print);
  if (warnings.length > 0 && !accept && !checked.alreadyShown) {
    print(`✗ Nothing was published. To accept the warnings, add ${ACCEPT}`);
    return 1;
  }

  const { outcome } = await importResults(
    {
      db,
      transactions: createTransactionRunner(db, { forcedConflicts: forcedConflictsFromEnv(env) }),
      clock: clockFromEnv(env),
      // The lines above tell what happened, without IDs.
      log: createLogger({ sink: () => undefined }),
    },
    {
      ...received,
      replaces: checked.shownResultSetId,
      acceptedWarnings: warnings.map(({ code }) => code),
      uploadedByAccountId: null,
      storageKey: null,
      via: "local_import",
    },
  );
  switch (outcome) {
    case "published":
      print("✓ Published");
      return 0;
    case "unchanged":
      print("✓ These results are shown already: nothing changed");
      return 0;
    default:
      print(`✗ Nothing was published: ${outcome}`);
      return 1;
  }
}

async function findCompetition(db: Database, idOrSlug: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM competitions WHERE slug = $1 OR id::text = lower($1)",
    [idOrSlug],
  );
  return rows[0]?.id ?? null;
}
