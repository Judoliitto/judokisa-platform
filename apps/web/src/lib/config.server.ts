import { readWebConfig } from "./dev-features.ts";

// Read once when the server module loads, so a refused setting stops start-up
// before any request is served (BR-DEV-005). The server build bundles this module,
// because the /_dev/ui route imports it.
export const webConfig = readWebConfig(process.env, { devServer: import.meta.env.DEV });
