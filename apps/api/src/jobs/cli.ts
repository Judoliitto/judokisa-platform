// Runs scheduled jobs by hand, locally only (ADR-0011). bin/job.ts is the start file.
import {
  createPool,
  createTransactionRunner,
  retryingReads,
  type Env,
  type Pool,
} from "@judokisa/db";
import { createLogger } from "@judokisa/log";
import { readApiConfig, type ApiConfig } from "../config.ts";
import { createNotifications } from "../notifications/service.ts";
import type { Job } from "./job.ts";
import { runJobs } from "./runner.ts";

/** Runs every job in the list. No job may have this name. */
export const nightly = "nightly";

export interface CliOptions {
  readonly args: readonly string[];
  readonly env: Env;
  readonly jobs: readonly Job[];
  /** Chosen by the start file, once the settings are read. */
  readonly delivery: (config: ApiConfig) => Parameters<typeof createNotifications>[0]["delivery"];
  /** Where a refusal is printed. */
  readonly print: (line: string) => void;
  /** Where log lines go. Default: standard output. */
  readonly logSink?: (line: string) => void;
}

/** The exit code: 0 when everything succeeded, 1 when a job failed, 2 when nothing was run. */
export async function runCli(options: CliOptions): Promise<0 | 1 | 2> {
  const { args, env, jobs, delivery, print, logSink } = options;
  // Compared directly: a missing setting must refuse, never count as local.
  if (env["JUDOKISA_ENV"] !== "local") {
    print("✗ pnpm job runs only locally: JUDOKISA_ENV must be `local`. See `pnpm bootstrap`.");
    return 2;
  }
  const [name] = args;
  const selected = name === nightly ? jobs : jobs.filter((job) => job.name === name);
  if (args.length !== 1 || (name !== nightly && selected.length === 0)) {
    print("✗ Give the name of one job: pnpm job <name>");
    print(`  Known names: ${[nightly, ...jobs.map((job) => job.name)].join(", ")}`);
    return 2;
  }

  let config: ApiConfig;
  let db: Pool;
  try {
    config = readApiConfig(env);
    db = createPool(env, 2);
  } catch (error) {
    // These messages name a setting, never its value.
    print(`✗ ${error instanceof Error ? error.message : "The settings are invalid"}`);
    return 2;
  }
  try {
    const { clock, forcedConflicts } = config;
    const results = await runJobs(selected, {
      services: {
        clock,
        db: retryingReads(db),
        transactions: createTransactionRunner(db, { forcedConflicts }),
        notifications: createNotifications({ clock, delivery: delivery(config) }),
      },
      log: createLogger({ sink: logSink }),
    });
    return results.every((result) => result.ok) ? 0 : 1;
  } finally {
    await db.end();
  }
}
