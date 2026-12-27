// Starts the API as a plain Node HTTP server (ADR-0007): locally with `pnpm dev`, and on
// Lambda through Lambda Web Adapter. Settings are checked before the port is opened, so a
// development feature configured in staging or production stops start-up (BR-DEV-005).
import { serve } from "@hono/node-server";
import { localIdentity } from "./local-identity.ts";
import { createTransactionRunner, createPool, type Pool } from "@judokisa/db";
import { code, createLogger, errorFields } from "@judokisa/log";
import { createApp } from "./app.ts";
import { deliveryFor, emailAdapterFor } from "./notifications/adapters/choose.ts";
import { startSending } from "./notifications/send-loop.ts";
import { createSender } from "./notifications/sender.ts";
import { createNotifications } from "./notifications/service.ts";
import { readApiConfig } from "./config.ts";
import { routes } from "./routes/index.ts";
import { localFolder } from "./storage/local-folder.ts";

const log = createLogger();

let config;
let db: Pool;
try {
  config = readApiConfig(process.env);
  // Connects on the first query. DATABASE_URL holds a password: never log it.
  db = createPool(process.env);
} catch (error) {
  log.error("api.start_refused", errorFields(error));
  // Rethrown so the process exits non-zero and the message, which names the setting, is printed.
  throw error;
}

const local = config.environment === "local";
const transactions = createTransactionRunner(db, { forcedConflicts: config.forcedConflicts });
const identity = local ? await localIdentity(config.clock, transactions) : undefined;
const app = createApp({
  routes,
  access: config.access,
  services: {
    clock: config.clock,
    db,
    transactions,
    notifications: createNotifications({ clock: config.clock, delivery: deliveryFor(config) }),
    ...(identity ? { identity } : {}),
    ...(config.filesFolder === undefined ? {} : { files: localFolder(config.filesFolder) }),
  },
});

const server = serve(
  { fetch: app.fetch, port: config.port, ...(local ? { hostname: "localhost" } : {}) },
  (info) => {
    log.info("api.started", {
      port: info.port,
      environment: code(config.environment),
      access: code(config.access),
      operations: routes.length,
    });
  },
);

// Set only locally: nothing else may start the sending in a process that keeps running.
const sending = config.email
  ? startSending(
      createSender({
        clock: config.clock,
        transactions,
        email: emailAdapterFor(config.email),
        siteUrl: config.email.siteUrl,
        log,
      }),
      log,
    )
  : undefined;

const stop = (): void => {
  server.close();
  void (sending?.stop() ?? Promise.resolve()).then(() => db.end());
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
