// Takes the place of src/contract-source.ts in the Lambda package, where the contract is ready as
// JSON beside the code: parsing the YAML would make every cold start longer (ADR-0007).
import { readFileSync } from "node:fs";
import type { Contract } from "../src/api-description.ts";

/** The file's name in the package. lambda-package.ts writes it. */
export const CONTRACT_JSON = "openapi.json";

export function readContract(): Contract {
  return JSON.parse(readFileSync(new URL(CONTRACT_JSON, import.meta.url), "utf8")) as Contract;
}
