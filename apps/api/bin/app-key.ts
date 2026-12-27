// `pnpm app-key` (features/open-api.md BR-API-023). The root script loads .env.local; settings in the
// shell win, so DATABASE_URL chooses the environment.
import { runAppKeyCli } from "../src/app-keys/cli.ts";

process.exitCode = await runAppKeyCli({
  args: process.argv.slice(2),
  env: process.env,
  print: (line) => {
    console.log(line);
  },
});
