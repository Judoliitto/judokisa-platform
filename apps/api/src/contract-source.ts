// Where the contract comes from when the API runs from its source files: specs/api/openapi.yaml.
// The Lambda package has bundle/contract-source.ts in this module's place, so the YAML file and
// its parser are needed only in development and tests (bundle/lambda-package.ts).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { Contract } from "./api-description.ts";

const CONTRACT_FILE = fileURLToPath(new URL("../../../specs/api/openapi.yaml", import.meta.url));

/**
 * `node --watch` follows imported modules only. This is the message with which the process reports
 * a module to its watcher, so that the dev server also restarts when another file changes
 * (test/api-description-watch.test.ts). Without a watcher there is nobody to tell.
 */
export function watchInDev(file: string): void {
  process.send?.({ "watch:require": [file] });
}

export function readContract(): Contract {
  watchInDev(CONTRACT_FILE);
  return parse(readFileSync(CONTRACT_FILE, "utf8")) as Contract;
}
