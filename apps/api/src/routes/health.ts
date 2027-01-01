import { errorFields } from "@judokisa/log";
import { problem } from "../problem.ts";
import { defineRoute, type RequestContext, type Route } from "../route.ts";

/** Where the health check is. It is answered without a key, also where the API is closed (BR-API-024). */
export const HEALTH_PATH = "/health";

/**
 * How long the database has to answer. Route 53 waits two seconds for the whole answer, and a cold
 * start takes up to about one of them.
 */
export const DATABASE_LIMIT_MS = 1_000;

class HealthTimeoutError extends Error {
  override name = "HealthTimeoutError";
}

/** Asks the database for the least there is: an answer, without reading any table. */
async function askDatabase({ services }: RequestContext): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new HealthTimeoutError());
    }, DATABASE_LIMIT_MS);
  });
  try {
    await Promise.race([services.db.query("SELECT 1"), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** `getHealth` (operations.md §3): says only whether the API runs and reaches the database. */
export const healthRoutes: readonly Route[] = [
  defineRoute({
    operationId: "getHealth",
    method: "get",
    path: HEALTH_PATH,
    permission: "health.view",
    cache: "private",
    logOnlyFailures: true,
    handler: async (context) => {
      try {
        await askDatabase(context);
      } catch (error) {
        context.log.error("health.database_unreachable", errorFields(error));
        throw problem(503, "service_unavailable");
      }
      return {};
    },
  }),
];
