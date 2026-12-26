// Checks the reader against JudoShiai files of a real competition, by hand and on a developer's
// computer only (BR-RES-033, AC-RES-027):
//   node packages/results/bin/check-files.ts <address of the folder>
//
// The files hold real people, also children. They are read into memory and parsed, never written.
// Everything printed is a count under a name from this repository: no value from the files, and no
// message of an error, since one may quote them.
import { FILE_NAMES, readJudoshiaiFiles } from "@judokisa/results/judoshiai";
import { prepareResults } from "../src/prepare.ts";
import { comparePools } from "./pool-scorings.ts";

type FailureCode = "refused_in_ci" | "address_missing" | "fetch_failed" | "unexpected_error";

class Failure extends Error {
  readonly code: FailureCode;
  constructor(code: FailureCode) {
    super(code);
    this.code = code;
  }
}

async function fetchFiles(folder: URL): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  for (const name of FILE_NAMES) {
    const response = await fetch(new URL(name, folder), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    if (response?.status === 404) continue; // The reader tells that it is missing.
    const content = response?.ok ? await response.bytes().catch(() => null) : null;
    if (content === null) throw new Failure("fetch_failed");
    files.set(name, content);
  }
  return files;
}

/** How many there are of each. */
const tally = (names: readonly string[]): [string, number][] =>
  [...Map.groupBy(names, (name) => name)]
    .map(([name, all]): [string, number] => [name, all.length])
    .sort(([a], [b]) => (a < b ? -1 : 1));

const print = (lines: readonly [string, number][]) => {
  for (const [name, count] of lines) console.log(`${name}: ${String(count)}`);
};

async function check(): Promise<void> {
  if (process.env["CI"] || process.env["GITHUB_ACTIONS"]) throw new Failure("refused_in_ci");
  const address = process.argv[2] ?? "";
  if (!/^https?:/.test(address) || !URL.canParse(address)) throw new Failure("address_missing");

  const files = await fetchFiles(new URL(address.endsWith("/") ? address : `${address}/`));
  print([["bytes", [...files.values()].reduce((sum, one) => sum + one.byteLength, 0)]]);
  const read = readJudoshiaiFiles(files);
  if (!read.ok) {
    print(tally(read.errors.map((one) => `error ${one.code} ${one.file ?? "all"}`)));
    process.exitCode = 1;
    return;
  }
  const { results, warnings } = prepareResults(read.results);
  const { classes } = results;
  const matches = classes.flatMap((one) => one.matches);
  print([
    ["classes", classes.length],
    ["competitors", classes.flatMap((one) => one.competitors).length],
    ["matches", matches.length],
    ["placements", classes.flatMap((one) => one.placements).length],
    ...tally(classes.map((one) => `class ${one.status} ${one.structure ?? "unknown"}`)),
    ...tally(matches.map((one) => `match ${one.isBye ? "bye" : (one.winReason ?? one.status)}`)),
    ...tally([...read.warnings, ...warnings].map((one) => `warning ${one.code}`)),
    ...tally(comparePools(classes)),
  ]);
}

try {
  await check();
} catch (error) {
  // Only the code: the message or the stack may quote the files.
  console.error(`failed: ${error instanceof Failure ? error.code : "unexpected_error"}`);
  process.exitCode = 1;
}
