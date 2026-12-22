// Services for tests that never reach the database: the generated authorization tests replace
// every handler, so a query here means a test is wired wrong.
import { testClock } from "@judokisa/db";
import type { Services } from "../src/route.ts";

function unexpectedDependency(): never {
  throw new Error("This test must not use a database or integration");
}

export function testServices(at: string): Services {
  return {
    clock: testClock(new Date(at)),
    db: { query: unexpectedDependency },
    transactions: { write: unexpectedDependency },
    recordPublishedCancellation: unexpectedDependency,
    recheckEligibility: unexpectedDependency,
  };
}
