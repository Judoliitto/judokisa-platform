// The job runner without a database (ADR-0011).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { describe, it } from "node:test";
import { createLogger } from "@judokisa/log";
import { nightly, runCli } from "../src/jobs/cli.ts";
import { jobs } from "../src/jobs/index.ts";
import type { Job } from "../src/jobs/job.ts";
import { reservedMs, runJobs } from "../src/jobs/runner.ts";
import { stubDelivery } from "../src/notifications/adapters/stub.ts";
import { testServices } from "./services.ts";

const src = join(import.meta.dirname, "../src");
const bin = join(import.meta.dirname, "../bin/job.ts");
const jobsFolder = join(src, "jobs") + sep;

/** Every file that `entry` imports with a relative path, directly or through others. */
function importsOf(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    for (const match of readFileSync(file, "utf8").matchAll(/["'](\.{1,2}\/[^"']+\.ts)["']/g)) {
      visit(join(dirname(file), match[1] ?? ""));
    }
  };
  visit(entry);
  return seen;
}

describe("a job has no HTTP address (hard rule 1)", () => {
  const inJobs = (files: Set<string>) => [...files].filter((file) => file.startsWith(jobsFolder));

  for (const start of ["main.ts", "lambda.ts"]) {
    it(`no API route, nor anything the API loads from ${start}, imports the jobs`, () => {
      const api = importsOf(join(src, start));
      assert.ok(
        api.has(join(src, "routes/index.ts")) && api.has(join(src, "competitions/status.ts")),
      );
      assert.deepEqual(inJobs(api), []);
    });
  }

  it("the check finds the jobs where they are imported", () => {
    assert.ok(inJobs(importsOf(bin)).includes(join(jobsFolder, "runner.ts")));
  });
});

describe("the job list", () => {
  it("has unique kebab-case names, none of them the name of the whole run", () => {
    const names = jobs.map((job) => job.name);
    assert.equal(new Set(names).size, names.length);
    for (const name of names) {
      assert.match(name, /^[a-z]+(-[a-z]+)*$/);
      assert.notEqual(name, nightly);
    }
  });
});

describe("pnpm job", () => {
  const start = (env: Record<string, string>, ...args: string[]) =>
    spawnSync(process.execPath, [bin, ...args], {
      env: { PATH: process.env["PATH"] ?? "", ...env },
      encoding: "utf8",
      timeout: 20_000,
    });

  for (const [setting, env] of [
    ["missing", {}],
    ["empty", { JUDOKISA_ENV: "" }],
    ["preview", { JUDOKISA_ENV: "preview" }],
    ["staging", { JUDOKISA_ENV: "staging" }],
    ["production", { JUDOKISA_ENV: "production" }],
  ] as const) {
    it(`refuses to run when JUDOKISA_ENV is ${setting}`, () => {
      const result = start({ DATABASE_URL: "postgres://localhost:1/none", ...env }, nightly);
      assert.equal(result.status, 2);
      assert.match(result.stderr, /JUDOKISA_ENV must be `local`/);
      assert.equal(result.stdout, "", "no run may start");
    });
  }

  const known: Job[] = [
    { name: "first-job", run: () => Promise.resolve() },
    { name: "second-job", run: () => Promise.resolve() },
  ];
  for (const args of [["no-such-job"], [], ["first-job", "second-job"]]) {
    it(`lists the known names for: pnpm job ${args.join(" ")}`, async () => {
      const printed: string[] = [];
      const exitCode = await runCli({
        args,
        env: { JUDOKISA_ENV: "local" },
        jobs: known,
        delivery: () => stubDelivery,
        print: (line) => printed.push(line),
        logSink: () => assert.fail("no run may start"),
      });
      assert.equal(exitCode, 2);
      assert.match(printed.join("\n"), /nightly, first-job, second-job/);
    });
  }
});

describe("the skipped count", () => {
  const ids = [1, 2, 3].map((n) => `0193a5c0-0000-7000-8000-00000000f00${String(n)}`);
  const count = async (
    batchSize: number,
    stillDue: (ids: readonly string[]) => readonly string[],
  ) => {
    const job: Job = {
      name: "partly",
      run: (run) =>
        run.eachDue<string>({
          name: "partly.change",
          batchSize,
          find: () => Promise.resolve(ids),
          lockDue: (_tx, batch) => Promise.resolve(stillDue(batch)),
          change: () => Promise.resolve(),
        }),
    };
    const [result] = await runJobs([job], {
      services: {
        ...testServices("2026-11-22T10:00:00Z"),
        transactions: {
          write: (_name, fn) => fn({ query: () => assert.fail("no query expected") }),
        },
      },
      log: createLogger({ sink: () => undefined }),
    });
    return [result?.changed, result?.skipped];
  };

  it("counts the records of a partly handled batch that were no longer due", async () => {
    assert.deepEqual(await count(3, (batch) => batch.slice(0, 1)), [1, 2]);
  });

  it("is zero when one ID has several rows", async () => {
    assert.deepEqual(await count(1, ([id = ""]) => [id, id]), [6, 0]);
  });
});

describe("the time limit", () => {
  it("starts no new batch or job when little time is left, and fails the run", async () => {
    let remaining = reservedMs;
    const lines: string[] = [];
    const changed: string[] = [];
    const slow: Job = {
      name: "slow",
      run: (run) =>
        run.eachDue<string>({
          name: "slow.change",
          find: () =>
            Promise.resolve([
              "0193a5c0-0000-7000-8000-00000000f001",
              "0193a5c0-0000-7000-8000-00000000f002",
            ]),
          lockDue: (_tx, ids) => Promise.resolve(ids),
          change: (_tx, rows) => {
            changed.push(...rows);
            remaining -= 1;
            return Promise.resolve();
          },
        }),
    };
    const next: Job = { name: "next", run: () => assert.fail("must not start") };
    const results = await runJobs([slow, next], {
      services: {
        ...testServices("2026-11-22T10:00:00Z"),
        transactions: {
          write: (_name, fn) => fn({ query: () => assert.fail("no query expected") }),
        },
      },
      log: createLogger({ sink: (line) => lines.push(line) }),
      remainingMs: () => remaining,
    });
    assert.deepEqual(changed, ["0193a5c0-0000-7000-8000-00000000f001"]);
    assert.deepEqual(results, [
      { job: "slow", ok: false, changed: 1, skipped: 0, failed: 0 },
      { job: "next", ok: false, changed: 0, skipped: 0, failed: 0 },
    ]);
    assert.equal(lines.filter((line) => line.includes("job.out_of_time")).length, 2);
  });
});
