// The results of the demo competition (sample-data.md §2.8), after the seed in `pnpm db:seed` and
// `pnpm db:reset`. They go through the same adapter and import service as any others
// (features/results-judoshiai-files.md BR-RES-031). When they are shown already, nothing changes.
import { join } from "node:path";
import { demoCompetition } from "@judokisa/db";
import { runLocalImport } from "../src/results/local-import.ts";

if (process.env["JUDOKISA_ENV"] === "local") {
  console.log(`  Results of ${demoCompetition}`);
  process.exitCode = await runLocalImport({
    args: [demoCompetition, "demo", "--accept-warnings"],
    env: process.env,
    workingFolder: join(import.meta.dirname, "../../../packages/db/seed/judoshiai"),
    print: (line) => {
      console.log(line);
    },
  });
} else {
  console.log(
    `  No results for ${demoCompetition}: this command imports them on the local stack only`,
  );
}
