import { createPool, type Pool } from "@judokisa/db";
import { errorFields, type Logger } from "@judokisa/log";
import { readApiConfig, type ApiConfig } from "./config.ts";

/**
 * What both start files, main.ts and lambda.ts, need first. A development feature configured in
 * staging or production stops the start here, before any request is answered (BR-DEV-005).
 */
export function readSettings(log: Logger): { config: ApiConfig; db: Pool } {
  try {
    // The pool connects on the first query. DATABASE_URL holds a password: never log it.
    return { config: readApiConfig(process.env), db: createPool(process.env) };
  } catch (error) {
    log.error("api.start_refused", errorFields(error));
    // Rethrown so the process exits non-zero and the message, which names the setting, is printed.
    throw error;
  }
}
