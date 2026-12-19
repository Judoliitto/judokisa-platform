// Services for tests that never reach the database: the generated authorization tests replace
// every handler, so a query here means a test is wired wrong.
import { testClock } from "@judokisa/db";
import type { Database, Services } from "../src/route.ts";

const noDatabase: Database = {
  query: () => {
    throw new Error("This test has no database");
  },
};

export function testServices(at: string): Services {
  return { clock: testClock(new Date(at)), db: noDatabase };
}
