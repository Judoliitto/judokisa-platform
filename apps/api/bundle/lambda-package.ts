// Builds the API into the files of its Lambda function. The deploy uses the same files as the
// test of the package (test/package/lambda.test.ts).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

const root = join(import.meta.dirname, "../../..");
const CONTRACT = "specs/api/openapi.yaml";

/** The function's `handler` setting. */
export const LAMBDA_HANDLER = "apps/api/src/lambda.handler";

/** The files of the package by their path in it. */
export async function lambdaPackage(): Promise<Record<string, string>> {
  const { outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: ["apps/api/src/lambda.ts"],
    // The same folders as in the repository, because the API reads the contract by a path
    // relative to its own file (src/api-description.ts).
    outfile: "apps/api/src/lambda.mjs",
    bundle: true,
    write: false,
    platform: "node",
    target: "node24",
    format: "esm",
    external: ["pg-native"],
    // Some dependencies are CommonJS and call `require` for Node's own modules.
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
    },
    // With NODE_OPTIONS=--enable-source-maps, the log tells an error's place in our own files.
    sourcemap: true,
    sourcesContent: false,
  });
  const files: Record<string, string> = {
    [CONTRACT]: readFileSync(join(root, CONTRACT), "utf8"),
  };
  for (const { path, text } of outputFiles) {
    files[`apps/api/src/${path.endsWith(".map") ? "lambda.mjs.map" : "lambda.mjs"}`] = text;
  }
  return files;
}
