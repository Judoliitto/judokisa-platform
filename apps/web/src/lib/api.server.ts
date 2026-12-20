import { createApiClient } from "@judokisa/api-client";
import { webConfig } from "./config.server";

// API client for loaders and actions on the rendering server. It reads data only
// through the public API, like any other client (ADR-0007, hard rule 1). Public
// pages must render the same for every visitor, so it sends no visitor credentials.
export const serverApi = createApiClient({ origin: webConfig.apiOrigin });
