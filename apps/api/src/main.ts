// Starts the API as a plain Node HTTP server (ADR-0007), locally with `pnpm dev`. On Lambda it
// starts from lambda.ts. Settings are checked before the port is opened (settings.ts).
import { serve } from "@hono/node-server";
import { localIdentity } from "./local-identity.ts";
import { createTransactionRunner } from "@judokisa/db";
import { code, createLogger } from "@judokisa/log";
import { createApp } from "./app.ts";
import { deliveryFor, emailAdapterFor } from "./notifications/adapters/choose.ts";
import { startSending } from "./notifications/send-loop.ts";
import { createSender } from "./notifications/sender.ts";
import { createNotifications } from "./notifications/service.ts";
import { routes } from "./routes/index.ts";
import { readSettings } from "./settings.ts";
import { localFolder } from "./storage/local-folder.ts";

const log = createLogger();

const { config, db } = readSettings(log);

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
