// The API on Lambda, behind API Gateway (ADR-0007). The same app as main.ts, without a port and
// without what exists only locally: the local folder and the sending of email.
import { handle } from "@hono/aws-lambda";
import { createTransactionRunner } from "@judokisa/db";
import { code, createLogger } from "@judokisa/log";
import { createApp } from "./app.ts";
import { mockSignIn } from "./mock-sign-in.ts";
import { deliveryFor } from "./notifications/adapters/choose.ts";
import { createNotifications } from "./notifications/service.ts";
import { routes } from "./routes/index.ts";
import { readSettings } from "./settings.ts";

const log = createLogger();
const { config, db } = readSettings(log);
const transactions = createTransactionRunner(db, { forcedConflicts: config.forcedConflicts });
const identity = await mockSignIn(config, transactions, log);

export const handler = handle(
  createApp({
    routes,
    access: config.access,
    services: {
      clock: config.clock,
      db,
      transactions,
      notifications: createNotifications({ clock: config.clock, delivery: deliveryFor(config) }),
      ...(identity ? { identity } : {}),
    },
  }),
);

log.info("api.started", {
  environment: code(config.environment),
  access: code(config.access),
  operations: routes.length,
});
