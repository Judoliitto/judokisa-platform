// AC-DEV-001 (developer-experience.md §8): after `pnpm bootstrap`, `pnpm dev` starts the local
// stack and the calendar at the local web address lists the sample competitions. CI's
// local-stack job runs this on a clean runner right after bootstrap, without AWS credentials,
// and the job as a whole must finish within 15 minutes (BR-DEV-001, BR-DEV-002, BR-DEV-007).
//
// Run it with `pnpm test:stack` after `pnpm bootstrap`. It starts its own `pnpm dev`, so stop
// one you have running first (the ports are taken otherwise).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, before, describe, it } from "node:test";
import { localEnv, port, root } from "./lib.mjs";

const env = localEnv();
const web = `http://localhost:${String(port(env, "JUDOKISA_WEB_PORT"))}`;
const api = `http://localhost:${String(port(env, "JUDOKISA_API_PORT"))}`;
const startTimeout = 180_000;

// The published competitions of sample-data.md §2, in calendar order; a draft that must not show.
const published = [
  "Lahden Marraskuun Judo 2026",
  "Tampereen Talvijudo 2026",
  "Pohjoisen Judokisat 2027",
  "Judon SM-kilpailut 2027",
];
const notPublic = ["Espoon Kevätjudo 2027"];

let dev;
let output = "";

/** The environment without anything AWS: local development needs none (BR-DEV-002). */
function withoutAws(source) {
  return Object.fromEntries(Object.entries(source).filter(([key]) => !key.startsWith("AWS_")));
}

async function get(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return { status: response.status, body: await response.text() };
  } catch {
    return { status: 0, body: "" };
  }
}

async function waitFor(url, ready) {
  const deadline = Date.now() + startTimeout;
  for (;;) {
    if (dev.exitCode !== null) assert.fail(`pnpm dev stopped:\n${output}`);
    const result = await get(url);
    if (ready(result)) return result;
    if (Date.now() > deadline) assert.fail(`${url} did not answer in time:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

before(() => {
  // Its own process group, so stopping it stops the API and web processes it started too.
  dev = spawn("pnpm", ["dev"], {
    cwd: root,
    env: withoutAws(process.env),
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [dev.stdout, dev.stderr]) {
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      output = (output + chunk).slice(-20_000);
    });
  }
});

after(async () => {
  if (dev.exitCode !== null) return;
  const exited = new Promise((resolve) => dev.once("exit", resolve));
  process.kill(-dev.pid, "SIGTERM");
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 10_000))]);
  if (dev.exitCode === null) process.kill(-dev.pid, "SIGKILL");
});

describe("AC-DEV-001: fresh clone runs", () => {
  it("the API lists the published sample competitions", async () => {
    const { body } = await waitFor(`${api}/api/v1/competitions`, (r) => r.status === 200);
    const names = JSON.parse(body).items.map((item) => item.name);
    assert.deepEqual(names, published);
  });

  it("the calendar at the local web address lists them, and no draft", async () => {
    const { status, body } = await waitFor(`${web}/`, (r) => r.status !== 0);
    assert.equal(status, 200, body);
    let from = 0;
    for (const name of published) {
      const at = body.indexOf(name, from);
      assert.ok(at >= 0, `the calendar lists ${name} in date order`);
      from = at + name.length;
    }
    for (const name of notPublic) assert.ok(!body.includes(name), `${name} is a draft`);
  });
});
