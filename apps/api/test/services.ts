// Services for tests that never reach the database: the generated authorization tests replace
// every handler, so a query here means a test is wired wrong.
import { testClock, type Clock } from "@judokisa/db";
import { deferredCompetitionIntegrations } from "../src/competitions/deferred-integrations.ts";
import { stubDelivery } from "../src/notifications/adapters/stub.ts";
import { createNotifications } from "../src/notifications/service.ts";
import type { Services } from "../src/route.ts";

function unexpectedDependency(): never {
  throw new Error("This test must not use a database or integration");
}

export function testServices(at: string): Services {
  return {
    clock: testClock(new Date(at)),
    db: { query: unexpectedDependency },
    transactions: { write: unexpectedDependency },
    notifications: { notify: unexpectedDependency },
    recheckEligibility: unexpectedDependency,
  };
}

/** The integrations a test against a real database wires, as main.ts does. */
export function testIntegrations(clock: Clock) {
  return {
    ...deferredCompetitionIntegrations,
    notifications: createNotifications({ clock, delivery: stubDelivery }),
  };
}
