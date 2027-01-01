// Builds the API into the files of its Lambda function. The deploy uses the same files as the
// test of the package (test/package/lambda.test.ts).
import { join } from "node:path";
import { build, type Plugin } from "esbuild";
import { readContract } from "../src/contract-source.ts";
import { CONTRACT_JSON } from "./contract-source.ts";

const root = join(import.meta.dirname, "../../..");
/** The folder of the function's files in the package. */
const FOLDER = "apps/api/src";

/** The function's `handler` setting. */
export const LAMBDA_HANDLER = "apps/api/src/lambda.handler";

/** The package reads its contract as JSON, without the YAML parser (contract-source.ts). */
const contractAsJson: Plugin = {
  name: "contract-as-json",
  setup(bundle) {
    bundle.onResolve({ filter: /\/contract-source\.ts$/ }, () => ({
      path: join(import.meta.dirname, "contract-source.ts"),
    }));
  },
};

/** The files of the package by their path in it. */
export async function lambdaPackage(): Promise<Record<string, string>> {
  const { outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: ["apps/api/src/lambda.ts"],
    outfile: `${FOLDER}/lambda.mjs`,
    plugins: [contractAsJson],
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
    [`${FOLDER}/${CONTRACT_JSON}`]: JSON.stringify(readContract()),
  };
  for (const { path, text } of outputFiles) {
    files[`${FOLDER}/${path.endsWith(".map") ? "lambda.mjs.map" : "lambda.mjs"}`] = text;
  }
  return files;
}
