import { createApiClient } from "@judokisa/api-client";

// API client for browser code: requests go to /api/v1 on the page's own origin
// (proxied to the local API in development, routed by CloudFront when deployed).
export const browserApi = createApiClient();
