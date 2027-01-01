// Turns the built website (`pnpm --filter @judokisa/web build`) into the files of its Lambda
// function. The deploy uses the same files as the test of the package.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { build, type Plugin } from "esbuild";

const web = join(import.meta.dirname, "..");
const SERVER_BUILD = join(web, "build/server/index.js");

/** The function's `handler` setting. */
export const LAMBDA_HANDLER = "lambda.handler";
/** The static files, which don't go into the function. */
export const STATIC_FILES = join(web, "build/client");

/**
 * Vite hides `require` behind a name of its own when a CommonJS dependency asks for React. With the
 * ordinary name, esbuild finds React and puts the same copy into the package. In a file split from
 * index.js the name is a function that returns `require`.
 */
const HIDDEN_REQUIRE = /(?:\(\/\* @__PURE__ \*\/ __require\(\)\)|\b__require)\((?=["'])/g;
const visibleRequire: Plugin = {
  name: "visible-require",
  setup(bundler) {
    bundler.onLoad({ filter: /build\/server\/(?:assets\/)?[^/]+\.js$/ }, ({ path }) => ({
      contents: readFileSync(path, "utf8").replace(HIDDEN_REQUIRE, "require("),
      loader: "js",
    }));
  },
};

/** The files of the package by their path in it. */
export async function lambdaPackage(): Promise<Record<string, string>> {
  if (!existsSync(SERVER_BUILD)) {
    throw new Error("Build the website first: pnpm --filter @judokisa/web build");
  }
  const { outputFiles } = await build({
    absWorkingDir: web,
    entryPoints: ["src/lambda.ts"],
    outfile: "lambda.mjs",
    bundle: true,
    write: false,
    platform: "node",
    target: "node24",
    format: "esm",
    // React chooses its production version by this, and so do we in config.server.ts.
    define: { "process.env.NODE_ENV": '"production"', "import.meta.env.DEV": "false" },
    // The name that React Router gives its build in Vite.
    plugins: [visibleRequire],
    alias: { "virtual:react-router/server-build": SERVER_BUILD },
    // The viewer of /api-docs is big, and only a browser loads it (src/routes/api-docs.tsx).
    external: ["./assets/ApiViewer-*"],
    // Some dependencies are CommonJS and call `require` for Node's own modules.
    banner: {
      js: 'import { createRequire as makeRequire } from "node:module"; const require = makeRequire(import.meta.url);',
    },
    // With NODE_OPTIONS=--enable-source-maps, the log tells an error's place in our own files.
    sourcemap: true,
    sourcesContent: false,
  });
  return Object.fromEntries(
    outputFiles.map(({ path, text }) => [
      path.endsWith(".map") ? "lambda.mjs.map" : "lambda.mjs",
      text,
    ]),
  );
}
