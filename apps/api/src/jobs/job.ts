// What a scheduled job is written against (ADR-0011). README.md, "Adding a scheduled job", has
// an example. The runner (runner.ts) calls the job and applies the rules that every job shares.
import type { Tx } from "@judokisa/db";
import type { AuditEntry } from "../audit.ts";
import type { Database, Services } from "../route.ts";

export interface Job {
  /** In kebab-case: `pnpm job <name>`, and `via` in the audit log is `job:<name>`. */
  readonly name: string;
  /** Awaits its steps one after another. A step that throws ends this job, not the next ones. */
  readonly run: (run: JobRun) => Promise<void>;
}

/** What a job gets. There is no account, role or principal: a job acts as nobody. */
export interface JobRun {
  /** The same ID as `requestId` on every log line of the run. */
  readonly runId: string;
  /** `job:<name>`, for code shared with the API that writes its own audit entry. */
  readonly via: `job:${string}`;
  readonly notifications: Services["notifications"];
  /** Handles everything that is due now. Call once for each kind of change the job makes. */
  readonly eachDue: <Row>(step: DueStep<Row>) => Promise<void>;
  /** Appends audit entries, at least one, with no acting account and this job in `via`. */
  readonly audit: (tx: Tx, entries: readonly JobAuditEntry[]) => Promise<void>;
}

export type JobAuditEntry = Pick<
  AuditEntry,
  "occurredAt" | "action" | "entityType" | "entityId" | "before" | "after"
>;

export interface DueStep<Row> {
  /** The transaction's name, also written to the log: "family.end_guardian_links". */
  readonly name: string;
  /**
   * The IDs of all records due at `now`. Decide from the data only, never from when the job last
   * ran, so that a missed night is caught up.
   */
  readonly find: (db: Database, now: Date) => Promise<readonly string[]>;
  /**
   * Checks again inside the transaction: the rows of these IDs that are still due, read with
   * `FOR UPDATE` and the same conditions as `find`. None means that somebody else got there
   * first, and `change` is not called. The lock is what stops two runs from both handling a
   * record, so never leave it out.
   */
  readonly lockDue: (tx: Tx, ids: readonly string[], now: Date) => Promise<readonly Row[]>;
  /**
   * Changes the locked rows so that they are no longer due, with the audit entry and notification
   * in the same transaction. May run more than once (a conflict repeats the transaction), so it
   * does nothing outside the database.
   */
  readonly change: (tx: Tx, rows: readonly Row[], now: Date) => Promise<void>;
  /**
   * IDs per transaction: 1 by default, at most 500. Raise it only for erasing in bulk, where
   * `lockDue` returns one row per ID (the run's `skipped` count relies on it). If a
   * batch fails, its records are tried one at a time, so only the bad one is skipped.
   */
  readonly batchSize?: number;
}
