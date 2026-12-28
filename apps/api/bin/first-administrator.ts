// `pnpm first-administrator` (features/admin.md BR-ADM-012). The root script loads .env.local;
// settings in the shell win, so DATABASE_URL chooses the environment.
import { askHidden, runFirstAdministratorCli } from "../src/users/first-administrator.ts";

process.exitCode = await runFirstAdministratorCli({
  args: process.argv.slice(2),
  env: process.env,
  ask: (question) => askHidden(question, process.stdin, process.stdout),
  print: (line) => {
    console.log(line);
  },
});
