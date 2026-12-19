// `pnpm stack:down`: stops the local containers. Data stays in the named volume;
// pass --volumes to delete it too (then run `pnpm bootstrap` again).
import { compose, envFile, fail, findCompose } from "./lib.mjs";
import { existsSync } from "node:fs";

const runtime = findCompose();
if (!runtime) fail("No container runtime with Compose was found.");
if (!existsSync(envFile)) fail("No .env.local found, so there is no local stack to stop.");
const result = compose(runtime.cli, [
  "down",
  ...process.argv.slice(2).filter((a) => a === "--volumes"),
]);
process.exit(result.status ?? 1);
