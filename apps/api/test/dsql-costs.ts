// Measures what the main pages and writes cost on Aurora DSQL (ADR-0003, #907 and #288): queries,
// times and DPUs. Only for the throwaway cluster, with sample data, in a schema of its own.
//
//   DSQL_USER=admin DSQL_HOST=… AWS_REGION=eu-north-1 node apps/api/test/dsql-costs.ts [times]
//
// Each operation gets a minute of its own, because CloudWatch gives DPUs by the minute. The result
// has no address, token or personal data; it also goes to artifacts/dsql-costs.txt.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  createPool,
  createTransactionRunner,
  readSeedSources,
  seed,
  testClock,
  usesDsql,
} from "@judokisa/db";
import { prepareSharedSchema } from "@judokisa/db/testing";
import { createApp } from "../src/app.ts";
import { localIdentity } from "../src/local-identity.ts";
import { routes } from "../src/routes/index.ts";
import { testIntegrations } from "./services.ts";

const root = join(import.meta.dirname, "../../..");
const onDsql = usesDsql(process.env);
const [cluster = "", , region = ""] = (process.env["DSQL_HOST"] ?? "").split(".");
// It writes, so it must never reach the developer's own database.
if (!onDsql && !/\/judokisa_test_\w+$/.test(process.env["DATABASE_URL"] ?? "")) {
  throw new Error("Set DSQL_HOST, or DATABASE_URL to a database named judokisa_test_…");
}
const REPEATS = 100;
/** `times`: only queries and times, which takes a minute or two, not the DPUs. */
const timesOnly = process.argv[2] === "times";
/** Locally there are no DPUs, so the operations need no minutes of their own. */
const slotMs = onDsql && !timesOnly ? 60_000 : 0;

const id = (n: number) => `0193a5c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const KAISA = id(4108);
const LEENA = id(4106);
const TALVIJUDO = id(202);
const ESPOO = id(205);
const MEN = id(40201);

let output = "";
function say(text: string) {
  output += `${text}\n`;
  console.log(text);
}

const schema = "judokisa_test_costs";
if (onDsql) await prepareSharedSchema(process.env, schema);
const pool = createPool(onDsql ? { ...process.env, DSQL_SCHEMA: schema } : process.env, 1);

/** What ran since the last reset, by kind. */
let counts = { access: 0, transaction: 0, application: 0 };
let retries = 0;
const access =
  /FROM (local_identities|accounts a JOIN persons|federation_roles WHERE account_id|competition_staff WHERE account_id|club_memberships WHERE person_id|delegations d JOIN persons c ON c\.id = d\.subject)/;
pool.on("connect", (client) => {
  const query = client.query.bind(client) as (...args: unknown[]) => unknown;
  Object.assign(client, {
    query: (...args: unknown[]) => {
      const text = (typeof args[0] === "string" ? args[0] : "").replace(/\s+/g, " ");
      if (/^(BEGIN|COMMIT|ROLLBACK)/.test(text)) counts.transaction += 1;
      else if (access.test(text)) counts.access += 1;
      else counts.application += 1;
      return query(...args);
    },
  });
});

const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const transactions = createTransactionRunner(pool, { onRetry: () => (retries += 1) });
await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
const identity = await localIdentity(clock, transactions);
const app = createApp({
  routes,
  services: { ...testIntegrations(clock), clock, db: pool, identity, transactions },
  logSink: () => undefined,
});
const [kaisa, leena] = [
  (await identity.signIn(KAISA)).accessToken,
  (await identity.signIn(LEENA)).accessToken,
];

async function call(
  expected: number,
  path: string,
  token?: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const { method = "GET", body, headers } = options;
  const response = await app.request(`/api/v1${path}`, {
    method,
    headers: {
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (response.status !== expected)
    throw new Error(`${method} ${path}: ${String(response.status)} ${text.slice(0, 300)}`);
  return response;
}

const managed = `/manage/competitions/${ESPOO}`;
const version = async () => (await call(200, managed, kaisa)).headers.get("etag") ?? "";
const edit = (expected: number, etag: string, run: number) =>
  call(expected, `/competitions/${ESPOO}/logistics`, kaisa, {
    method: "PATCH",
    body: { venueName: `Halli ${String(run)}` },
    headers: { "if-match": etag },
  });

const { rows: people } = await pool.query<{ id: string }>(
  `SELECT id FROM persons WHERE id > $1 AND id NOT IN
     (SELECT p.person_id FROM entry_participants p JOIN entries e ON e.id = p.entry_id
       WHERE e.competition_id = $2)
    ORDER BY id LIMIT $3`,
  [id(100_000), TALVIJUDO, REPEATS],
);
let etag = "";
const operations: [string, (run: number) => Promise<unknown>][] = [
  ["nothing (background)", () => sleep(slotMs ? 400 : 0)],
  ["public: list of competitions", () => call(200, "/competitions")],
  ["public: one competition", () => call(200, `/competitions/${TALVIJUDO}`)],
  ["public: its competitors", () => call(200, `/competitions/${TALVIJUDO}/competitors`)],
  ["public: its categories", () => call(200, `/competitions/${TALVIJUDO}/categories`)],
  ["signed in: who am I", () => call(200, "/me", leena)],
  ["signed in: my entries", () => call(200, "/me/entries", leena)],
  [
    "signed in: registration options",
    () => call(200, `/competitions/${TALVIJUDO}/registration-options`, leena),
  ],
  [
    "write: register one competitor",
    (run) =>
      call(200, `/competitions/${TALVIJUDO}/entries`, kaisa, {
        method: "POST",
        headers: { "idempotency-key": randomUUID() },
        body: {
          entries: [
            {
              personId: people[run]?.id,
              categoryId: MEN,
              weightClass: "-81",
              clubId: null,
              contactEmail: "koti@example.com",
              acceptWarnings: true,
            },
          ],
        },
      }),
  ],
  ["staff: managed competitions", () => call(200, "/manage/competitions", kaisa)],
  ["staff: one managed competition", () => call(200, managed, kaisa)],
  [
    "staff: entries of a competition",
    () => call(200, `/competitions/${TALVIJUDO}/entries?limit=200`, kaisa),
  ],
  [
    "write: small edit",
    async (run) => {
      if (run === 0) etag = await version();
      clock.advance(1000);
      etag = (await edit(200, etag, run)).headers.get("etag") ?? "";
    },
  ],
  ["write: stale edit, refused", (run) => edit(412, '"2020-01-01T00:00:00.000Z"', run)],
];

interface Measured {
  name: string;
  minute: number;
  runs: number;
}
const measured: Measured[] = [];
say(
  `${String(operations.length)} operations, about ${String(slotMs ? operations.length + 5 : 2)} minutes`,
);
for (const [name, run] of operations) {
  if (slotMs) await sleep(slotMs - (Date.now() % slotMs) + 3000);
  const minute = Math.floor(Date.now() / 60_000);
  counts = { access: 0, transaction: 0, application: 0 };
  retries = 0;
  const times: number[] = [];
  const until = performance.now() + 45_000;
  for (let i = 0; i < REPEATS && performance.now() < until; i += 1) {
    const start = performance.now();
    await run(i);
    times.push(performance.now() - start);
  }
  const runs = times.length;
  const first = times[0] ?? 0;
  const sorted = times.sort((a, b) => a - b);
  const at = (part: number) => String(Math.round(sorted[Math.ceil(runs * part) - 1] ?? 0));
  const each = (count: number) => (count / runs).toFixed(1).replace(/\.0$/, "");
  measured.push({ name, minute, runs });
  say(
    `${name}: ${String(runs)} times; first ${String(Math.round(first))} ms, median ${at(0.5)} ms, ` +
      `95 % ${at(0.95)} ms; queries each: ${each(counts.access)} access, ` +
      `${each(counts.transaction)} transaction, ${each(counts.application)} application; ` +
      `${String(retries)} retries`,
  );
}
const {
  rows: [size],
} = await pool.query<{ rows: number }>("SELECT count(*)::int AS rows FROM audit_entries");
await pool.end();
say(`Audit entries written: ${String(size?.rows ?? 0)}`);

interface Metric {
  MetricName: string;
  Namespace: string;
  Dimensions: { Name: string; Value: string }[];
}
function aws(...args: string[]): unknown {
  const text = execFileSync("aws", [...args, "--region", region, "--output", "json"], {
    encoding: "utf8",
    maxBuffer: 50_000_000,
  });
  return JSON.parse(text);
}

/** The DPUs of each minute, from CloudWatch. It has them a few minutes late. */
async function dpus() {
  await sleep(4 * 60_000);
  const { Metrics } = aws(...["cloudwatch", "list-metrics", "--namespace", "AWS/AuroraDSQL"]) as {
    Metrics: Metric[];
  };
  const ours = Metrics.filter(({ Dimensions }) =>
    Dimensions.some(({ Value }) => Value === cluster || Value.endsWith(`/${cluster}`)),
  );
  say(`Metrics: ${[...new Set(ours.map(({ MetricName }) => MetricName))].sort().join(", ")}`);
  const from = Math.min(...measured.map(({ minute }) => minute)) * 60_000;
  const seen = new Map<string, Map<number, number>>();
  for (const { MetricName, Namespace, Dimensions } of ours) {
    if (!/DPU$/.test(MetricName)) continue;
    const { Datapoints } = aws(
      ...["cloudwatch", "get-metric-statistics", "--namespace", Namespace],
      ...["--metric-name", MetricName, "--statistics", "Sum", "--period", "60"],
      ...["--start-time", new Date(from).toISOString(), "--end-time", new Date().toISOString()],
      ...["--dimensions", ...Dimensions.map(({ Name, Value }) => `Name=${Name},Value=${Value}`)],
    ) as { Datapoints: { Timestamp: string; Sum: number }[] };
    seen.set(
      MetricName,
      new Map(Datapoints.map((p) => [Math.floor(Date.parse(p.Timestamp) / 60_000), p.Sum])),
    );
  }
  for (const { name, minute, runs } of measured) {
    const values = [...seen].map(([metric, byMinute]) => {
      const sum = byMinute.get(minute);
      return `${metric} ${sum === undefined ? "none" : (sum / runs).toFixed(4)}`;
    });
    say(`DPU each, ${name}: ${values.join(", ")}`);
  }
}

if (slotMs) {
  try {
    await dpus();
  } catch (error) {
    // The message of a failed command repeats its arguments, so it is not printed.
    say(`CloudWatch could not be read (${error instanceof Error ? error.name : "unknown"})`);
  }
}
mkdirSync(join(root, "artifacts"), { recursive: true });
writeFileSync(join(root, "artifacts/dsql-costs.txt"), output);
say("Finished");
