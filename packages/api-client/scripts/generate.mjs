// Generates src/schema.ts from the API contract (specs/api/openapi.yaml, ADR-0005).
// `--check` fails if the committed file is out of date, so CI catches a contract
// change without a regenerated client.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";
import { format, resolveConfig } from "prettier";

const contract = new URL("../../../specs/api/openapi.yaml", import.meta.url);
const target = fileURLToPath(new URL("../src/schema.ts", import.meta.url));

const header =
  "// Generated from specs/api/openapi.yaml by scripts/generate.mjs. Do not edit;\n" +
  "// run `pnpm --filter @judokisa/api-client generate` after changing the contract.\n\n";

const ast = await openapiTS(contract, { alphabetize: true });
const source = await format(header + astToString(ast), {
  ...(await resolveConfig(target)),
  filepath: target,
});

if (process.argv.includes("--check")) {
  const current = await readFile(target, "utf8").catch(() => "");
  if (current !== source) {
    console.error(
      "packages/api-client/src/schema.ts is out of date with specs/api/openapi.yaml.\n" +
        "Run: pnpm --filter @judokisa/api-client generate",
    );
    process.exit(1);
  }
} else {
  await writeFile(target, source);
  console.log("Wrote packages/api-client/src/schema.ts");
}
