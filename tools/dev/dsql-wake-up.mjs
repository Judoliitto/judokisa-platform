// Measures how an Aurora DSQL cluster wakes up after quiet periods (ADR-0003, #907). Nothing else
// may use the cluster meanwhile. It only reads, and prints no address or token.
//
//   DSQL_USER=admin DSQL_HOST=… AWS_REGION=eu-north-1 node tools/dev/dsql-wake-up.mjs 10 60 480
//
// The arguments are the quiet periods in minutes. Results also go to artifacts/dsql-wake-up.txt.
import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { createPool, dsqlConfig } from "../../packages/db/src/pool.ts";

const host = process.env.DSQL_HOST ?? "";
const cluster = host.split(".")[0];
const env = { ...process.env };
delete env.DATABASE_URL;
const periods = process.argv.slice(2).map(Number);
if (!cluster || periods.length === 0 || periods.some((minutes) => !(minutes > 0))) {
  console.error("Set DSQL_HOST and DSQL_USER, and give the quiet periods in minutes");
  process.exit(2);
}

const artifacts = join(import.meta.dirname, "../../artifacts");
mkdirSync(artifacts, { recursive: true });
const hide = (text) => text.replaceAll(host, "<cluster>").replaceAll(cluster, "<cluster>");
function say(text) {
  const line = `${new Date().toLocaleString("sv-SE")}  ${hide(text)}`;
  console.log(line);
  appendFileSync(join(artifacts, "dsql-wake-up.txt"), `${line}\n`);
}

const run = promisify(execFile);
/** Asks AWS, not the database, so it is not traffic to the cluster. */
async function status() {
  try {
    const { stdout } = await run("aws", [
      ...["dsql", "get-cluster", "--identifier", cluster, "--query", "status"],
      ...["--region", host.split(".")[2], "--output", "text"],
    ]);
    return stdout.trim();
  } catch {
    return "unknown (is the AWS login still valid?)";
  }
}

async function timed(action) {
  const start = performance.now();
  const value = await action();
  return { value, ms: Math.round(performance.now() - start) };
}

/** One new connection. Tries again every second, for at most five minutes. */
async function connectOnce(label) {
  const start = performance.now();
  for (let attempt = 1; ; attempt += 1) {
    const pool = createPool(env, 1);
    pool.on("error", () => undefined);
    try {
      const token = await timed(() => dsqlConfig(env).password());
      const connected = await timed(() => pool.connect());
      const client = connected.value;
      try {
        const first = await timed(() => client.query("SELECT 1"));
        const table = await timed(() => client.query("SELECT count(*) FROM pg_class"));
        const all = Math.round(performance.now() - start);
        say(
          `${label}: token ${String(token.ms)} ms, connection ${String(connected.ms)} ms, ` +
            `first query ${String(first.ms)} ms, second ${String(table.ms)} ms; ` +
            `attempt ${String(attempt)}, ${String(all)} ms in all`,
        );
      } finally {
        client.release(true);
      }
      return;
    } catch (error) {
      const ms = Math.round(performance.now() - start);
      say(`${label}: attempt ${String(attempt)} failed after ${String(ms)} ms: ${String(error)}`);
      if (ms > 5 * 60_000) return;
      await sleep(1000);
    } finally {
      await pool.end();
    }
  }
}

say(`Status at the start: ${await status()}`);
await connectOnce("Before");
for (const minutes of periods) {
  const end = Date.now() + minutes * 60_000;
  say(`Quiet for ${String(minutes)} minutes`);
  let last = "";
  while (Date.now() < end) {
    const now = await status();
    if (now !== last) say(`  status ${now}`);
    last = now;
    await sleep(Math.max(0, Math.min(60_000, end - Date.now())));
  }
  say(`Status before connecting: ${await status()}`);
  await connectOnce(`After ${String(minutes)} minutes`);
  await connectOnce("Right after");
  say(`Status after: ${await status()}`);
}
say("Finished");
