// Shows why the two long lists are slow on Aurora DSQL (ADR-0003, #907): the slow queries, how
// DSQL runs them, and whether fresh statistics or smaller queries help. Run it after
// dsql-costs.ts, whose schema and sample data it uses. Only for the throwaway cluster.
//
//   DSQL_USER=admin DSQL_HOST=… AWS_REGION=eu-north-1 node apps/api/test/dsql-plans.ts
import { createPool, createTransactionRunner, testClock, usesDsql } from "@judokisa/db";
import { createApp } from "../src/app.ts";
import { localIdentity } from "../src/local-identity.ts";
import type { Services } from "../src/route.ts";
import { routes } from "../src/routes/index.ts";
import { testIntegrations } from "./services.ts";

const onDsql = usesDsql(process.env);
// It refreshes statistics, so it stays away from the developer's own database.
if (!onDsql && !/\/judokisa_test_\w+$/.test(process.env["DATABASE_URL"] ?? "")) {
  throw new Error("Set DSQL_HOST, or DATABASE_URL to a database named judokisa_test_…");
}
const pool = createPool(
  onDsql ? { ...process.env, DSQL_SCHEMA: "judokisa_test_costs" } : process.env,
  1,
);
const id = (n: number) => `0193a5c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const TALVIJUDO = id(202);

interface Ran {
  text: string;
  values: unknown[] | undefined;
  rows: number;
  times: number[];
}
let ran = new Map<string, Ran>();
const timed = {
  query: async <Row extends Record<string, unknown>>(text: string, values?: unknown[]) => {
    const start = performance.now();
    const result = await pool.query<Row>(text, values);
    const query = ran.get(text) ?? { text, values, rows: result.rows.length, times: [] };
    query.times.push(performance.now() - start);
    ran.set(text, query);
    return result;
  },
};
// The handlers only call it with a text and values.
const db = timed as Services["db"];

const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const transactions = createTransactionRunner(pool);
const identity = await localIdentity(clock, transactions);
const app = createApp({
  routes,
  services: { ...testIntegrations(clock), clock, db, identity, transactions },
  logSink: () => undefined,
});
const { accessToken } = await identity.signIn(id(4108));

const median = (times: readonly number[]) =>
  Math.round([...times].sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0);
const short = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 90);

async function measure(label: string, explain: boolean) {
  for (const [name, path] of [
    ["public list", `/competitions/${TALVIJUDO}/competitors`],
    ["staff list", `/competitions/${TALVIJUDO}/entries?limit=200`],
  ] as const) {
    ran = new Map();
    const times: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const start = performance.now();
      const response = await app.request(`/api/v1${path}`, {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      if (response.status !== 200) throw new Error(`${name}: ${String(response.status)}`);
      await response.text();
      times.push(performance.now() - start);
    }
    console.log(`\n== ${name}, ${label}: ${String(median(times))} ms`);
    const slow = [...ran.values()].filter((query) => median(query.times) >= (onDsql ? 15 : 0));
    for (const { text, values, rows, times: each } of slow) {
      console.log(`${String(median(each))} ms, ${String(rows)} rows: ${short(text)}`);
      if (!explain) continue;
      const plan = await pool.query<{ "QUERY PLAN": string }>(`EXPLAIN ANALYZE ${text}`, values);
      // Without lists of IDs.
      for (const row of plan.rows) console.log(`    ${row["QUERY PLAN"].slice(0, 150)}`);
    }
  }
}

/** The people of the list in four small queries instead of one with joins. */
async function inSteps() {
  const times: number[] = [];
  let found = 0;
  for (let i = 0; i < 5; i += 1) {
    const start = performance.now();
    const ids = async (text: string, values: unknown[]) =>
      (await pool.query<{ id: string; other: string | null }>(text, values)).rows;
    const entries = await ids(
      "SELECT id, category_id AS other FROM entries WHERE competition_id = $1 AND status = 'registered'",
      [TALVIJUDO],
    );
    const participants = await ids(
      `SELECT person_id AS id, club_id_snapshot AS other FROM entry_participants
        WHERE entry_id = ANY($1::uuid[])`,
      [entries.map((row) => row.id)],
    );
    const persons = await ids(
      "SELECT id, last_name AS other FROM persons WHERE id = ANY($1::uuid[])",
      [participants.map((row) => row.id)],
    );
    await ids("SELECT id, display_name AS other FROM clubs WHERE id = ANY($1::uuid[])", [
      [...new Set(participants.flatMap(({ other }) => (other === null ? [] : [other])))],
    ]);
    found = persons.length;
    times.push(performance.now() - start);
  }
  console.log(`\n== in four small queries: ${String(median(times))} ms, ${String(found)} people`);
}

await measure("as it is", true);
await inSteps();
for (const table of ["entries", "entry_participants", "persons", "clubs", "categories"])
  await pool.query(`ANALYZE ${table}`);
await measure("with fresh statistics", false);
await pool.end();
console.log("Finished");
