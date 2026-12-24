// `pnpm job <name>` and `pnpm job nightly` (ADR-0011). The root script loads .env.local; settings
// in the shell win. Like src/main.ts, this start file chooses the delivery adapter.
import { runCli } from "../src/jobs/cli.ts";
import { jobs } from "../src/jobs/index.ts";
import { deliveryFor } from "../src/notifications/adapters/choose.ts";

process.exitCode = await runCli({
  args: process.argv.slice(2),
  env: process.env,
  jobs,
  delivery: deliveryFor,
  print: (line) => {
    console.error(line);
  },
});
