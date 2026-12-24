// Runs scheduled jobs by the shared rules of ADR-0011. `pnpm job` (cli.ts) calls it, and so will
// the start file on AWS (#214). Logs hold IDs, counts and codes only (hard rule 2): an error's
// message is never written, because a database error can quote the row.
import { code, errorFields, logId, type LogCode, type Logger } from "@judokisa/log";
import { appendAudits } from "../audit.ts";
import type { Services } from "../route.ts";
import type { DueStep, Job, JobRun } from "./job.ts";

export type JobServices = Pick<Services, "clock" | "db" | "transactions" | "notifications">;

export interface RunOptions {
  readonly services: JobServices;
  /** One logger per run: its `requestId` is the run ID. */
  readonly log: Logger;
  /** Milliseconds until the run is stopped from outside. Default: no limit. */
  readonly remainingMs?: () => number;
}

export interface JobResult {
  readonly job: string;
  /** False if a record or a step failed, or if time ran out before everything was handled. */
  readonly ok: boolean;
  /** Rows changed. */
  readonly changed: number;
  /** IDs that were found due but had nothing left to do in their transaction. */
  readonly skipped: number;
  /** IDs whose change failed. They are still due in the next run. */
  readonly failed: number;
}

/** ADR-0011, "Transaction size". */
const maxBatchSize = 500;

/** No batch starts with less time than this left: a conflicting write retries for up to 10 s. */
export const reservedMs = 30_000;

class OutOfTimeError extends Error {
  override name = "OutOfTimeError";
}

/** Job and step names are written in the source code; `code` checks the format again. */
const nameCode = (name: string): LogCode => code(name.replaceAll("-", "_") as "source_name");

/** The error's type and place, and the SQLSTATE of a database error. */
function failureFields(error: unknown) {
  const value = typeof error === "object" && error !== null && "code" in error ? error.code : null;
  // Every SQLSTATE has a digit, so no name can pass for one.
  const isSqlState = typeof value === "string" && /^(?=.*\d)[0-9A-Z]{5}$/.test(value);
  return {
    ...errorFields(error),
    sqlState: isSqlState ? code(`sqlstate_${value.toLowerCase()}`) : undefined,
  };
}

/**
 * Runs the jobs in order. A failing job doesn't stop the next ones. Never throws: the caller must
 * fail the run if any result is not `ok`.
 */
export async function runJobs(jobs: readonly Job[], options: RunOptions): Promise<JobResult[]> {
  const { log } = options;
  log.info("jobs.run_started", { jobs: jobs.length });
  const results: JobResult[] = [];
  for (const job of jobs) results.push(await runJob(job, options));
  const failedJobs = results.filter((result) => !result.ok).length;
  if (failedJobs > 0) log.error("jobs.run_failed", { jobs: jobs.length, failedJobs });
  else log.info("jobs.run_finished", { jobs: jobs.length });
  return results;
}

async function runJob(job: Job, options: RunOptions): Promise<JobResult> {
  const { services, remainingMs = () => Infinity } = options;
  const log = options.log.child({ job: nameCode(job.name) });
  const counts = { changed: 0, skipped: 0, failed: 0 };
  let completed = false;

  const assertTimeLeft = () => {
    if (remainingMs() < reservedMs) throw new OutOfTimeError();
  };

  /** One transaction. The clock is read again on every attempt. */
  async function changeDue<Row>(step: DueStep<Row>, ids: readonly string[]) {
    assertTimeLeft();
    const changed = await services.transactions.write(step.name, async (tx) => {
      const now = services.clock.now();
      const rows = await step.lockDue(tx, ids, now);
      if (rows.length > 0) await step.change(tx, rows, now);
      return rows.length;
    });
    counts.changed += changed;
    // With one ID per transaction there may be many rows; in a batch each ID is one row.
    counts.skipped += Math.max(0, ids.length - changed);
  }

  async function eachDue<Row>(step: DueStep<Row>) {
    const stepLog = log.child({ step: nameCode(step.name) });
    const batchSize = step.batchSize ?? 1;
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > maxBatchSize) {
      throw new RangeError(`batchSize must be from 1 to ${String(maxBatchSize)}`);
    }
    assertTimeLeft();
    const due = await step.find(services.db, services.clock.now());
    stepLog.info("job.due_found", { found: due.length });

    const changeOne = async (id: string) => {
      try {
        await changeDue(step, [id]);
      } catch (error) {
        if (error instanceof OutOfTimeError) throw error;
        counts.failed += 1;
        stepLog.error("job.record_failed", { recordId: logId(id), ...failureFields(error) });
      }
    };

    for (let start = 0; start < due.length; start += batchSize) {
      const ids = due.slice(start, start + batchSize);
      if (ids.length > 1) {
        try {
          await changeDue(step, ids);
          continue;
        } catch (error) {
          if (error instanceof OutOfTimeError) throw error;
          stepLog.warn("job.batch_failed", { records: ids.length, ...failureFields(error) });
        }
      }
      for (const id of ids) await changeOne(id);
    }
  }

  const via = `job:${job.name}` as const;
  const run: JobRun = {
    runId: log.requestId,
    via,
    notifications: services.notifications,
    eachDue,
    audit: (tx, entries) =>
      appendAudits(
        tx,
        entries.map((entry) => ({ ...entry, actorAccountId: null, via })),
      ),
  };

  try {
    assertTimeLeft();
    await job.run(run);
    completed = true;
  } catch (error) {
    if (error instanceof OutOfTimeError) log.error("job.out_of_time");
    else log.error("job.stopped", failureFields(error));
  }
  const ok = completed && counts.failed === 0;
  if (ok) log.info("job.finished", counts);
  else log.error("job.failed", counts);
  return { job: job.name, ok, ...counts };
}
