// `pnpm results:import` (features/results-judoshiai-files.md BR-RES-031). The root script loads
// .env.local; settings in the shell win. pnpm gives the folder it was started in as INIT_CWD.
import { runLocalImport } from "../src/results/local-import.ts";

process.exitCode = await runLocalImport({
  args: process.argv.slice(2),
  env: process.env,
  workingFolder: process.env["INIT_CWD"] ?? process.cwd(),
  print: (line) => {
    console.log(line);
  },
});
