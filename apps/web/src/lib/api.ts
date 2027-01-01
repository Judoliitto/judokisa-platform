import { createApiClient } from "@judokisa/api-client";
import { changedCookie, isChange } from "./changed.ts";

// API client for browser code: requests go to /api/v1 on the page's own origin
// (proxied to the local API in development, routed by CloudFront when deployed).
export const browserApi = createApiClient();

// Every write of the site goes through this client, so this is the one place that marks it.
browserApi.use({
  onResponse({ request, response }) {
    if (isChange(request, response)) {
      document.cookie = changedCookie(Date.now(), location.protocol);
    }
  },
});
