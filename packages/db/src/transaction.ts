// The retry wrapper for write transactions (ADR-0003, architecture.md cross-cutting rule 5,
// developer-experience.md BR-DEV-008 and §5.6).
//
// Every write runs here: at REPEATABLE READ, as on Aurora DSQL, where concurrent writes fail at
// commit with a conflict instead of waiting for a lock. A conflict rolls the attempt back and
// runs the whole function again after a short random wait, until `timeLimitMs` has passed. The
// function must therefore be idempotent and do nothing outside the database (no email, no
// HTTP calls): anything it does may run more than once.
//
// The limit is a time, not a number of attempts. Of overlapping writers to one row only one
// commits per round, so in a burst of n writers the last one needs up to n rounds, however well
// the system works (#451). A waiting writer holds no connection.
//
// Test mode: `forcedConflicts` names transactions whose first attempt is rolled back with a
// conflict after the function has run, so every write's retry path can be tested without a
// real race. It is a development feature, refused outside local and preview (BR-DEV-005).
import { assertDevFeatureAllowed, type Env } from "./environment.ts";

export interface QueryResult<Row> {
  rows: Row[];
  rowCount: number | null;
  /** The command tag; node-postgres sets it (COMMIT on an aborted transaction reports ROLLBACK). */
  command?: string;
}

/** The part of a database connection the wrapper needs; a `pg` PoolClient satisfies it. */
export interface Connection {
  query(text: string, values?: unknown[]): Promise<QueryResult<Record<string, unknown>>>;
  release(destroy?: boolean | Error): void;
}

/** Where connections come from; a `pg` Pool satisfies it. */
export interface ConnectionSource {
  connect(): Promise<Connection>;
}

/** What the function inside a transaction may do: run queries. */
export interface Tx {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<Row>>;
}

export interface RetryInfo {
  /** The transaction's name, e.g. "entry.create". */
  name: string;
  /** The attempt that conflicted, from 1. */
  attempt: number;
  /** The SQLSTATE of the conflict, e.g. 40001. */
  code: string;
  /** True when the test mode caused the conflict. */
  forced: boolean;
}

export interface RetryOptions {
  /**
   * No new attempt starts later than this after the work began, waits for a connection
   * included. The first attempt always runs. Default 10 s, well inside API Gateway's 30 s.
   */
  timeLimitMs?: number;
  /** First wait before a retry; it doubles each time up to `maxDelayMs`. Default 20 ms. */
  baseDelayMs?: number;
  /** Longest wait before a retry. Default 500 ms. */
  maxDelayMs?: number;
  /** Waits; injectable so unit tests don't sleep. */
  sleep?: (milliseconds: number) => Promise<void>;
  /** Milliseconds on a clock that never goes back; injectable for tests. */
  elapsed?: () => number;
  /** A number in [0, 1) for the random part of the wait; injectable for tests. */
  random?: () => number;
}

export interface TransactionOptions extends RetryOptions {
  /** Test mode: names of transactions whose first attempt conflicts. */
  forcedConflicts?: Iterable<string>;
  /** Called before each retry, e.g. to count conflicts. Gets identifiers and codes only. */
  onRetry?: (info: RetryInfo) => void;
}

export interface TransactionRunner {
  /** Runs `fn` in a write transaction, retrying it on conflicts. */
  write<T>(name: string, fn: (tx: Tx) => Promise<T>): Promise<T>;
}

/**
 * SQLSTATEs that mean "another transaction got there first; try again":
 * - 40001 serialization_failure (PostgreSQL at REPEATABLE READ; also used by DSQL)
 * - 40P01 deadlock_detected (PostgreSQL)
 * DSQL sends 40001 too, seen on a cluster (#907). Its own code is only in the message: OC000 for
 * rows and OC001 for a table that changed.
 */
export const conflictCodes: ReadonlySet<string> = new Set(["40001", "40P01"]);

export function conflictCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const code = error.code;
  return typeof code === "string" && conflictCodes.has(code) ? code : undefined;
}

export function isConflict(error: unknown): boolean {
  return conflictCode(error) !== undefined;
}

/** The conflict the test mode raises; looks like PostgreSQL's own serialization failure. */
export class ForcedConflictError extends Error {
  readonly code = "40001";
  constructor(name: string) {
    super(`Forced conflict on the first attempt of "${name}" (test mode)`);
    this.name = "ForcedConflictError";
  }
}

/** Still conflicting at the time limit. Callers map it to "try again" (e.g. HTTP 503). */
export class TransactionConflictError extends Error {
  readonly transaction: string;
  readonly attempts: number;
  constructor(name: string, attempts: number, cause: unknown) {
    super(`Write transaction "${name}" still conflicted after ${String(attempts)} attempts`, {
      cause,
    });
    this.name = "TransactionConflictError";
    this.transaction = name;
    this.attempts = attempts;
  }
}

/**
 * Thrown when COMMIT finds the transaction already aborted: a statement failed and the function
 * caught the error and carried on. Nothing was written.
 */
export class TransactionAbortedError extends Error {
  constructor(name: string) {
    super(`Write transaction "${name}" was aborted by an earlier error and rolled back`);
    this.name = "TransactionAbortedError";
  }
}

/** Transaction names are codes like "entry.create", so they are safe to log. */
const namePattern = /^[a-z][a-z0-9]*(?:[._][a-z0-9]+)*$/;

const defaultTimeLimitMs = 10_000;

const defaultSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/**
 * Runs `attempt` until it doesn't conflict or the time limit passes; then throws what `giveUp`
 * makes. Running it again must be safe: this function can't check that.
 */
export async function retryConflicts<T>(
  attempt: (number: number) => Promise<T>,
  giveUp: (attempts: number, cause: unknown) => Error,
  options: RetryOptions = {},
  onRetry?: (attempt: number, code: string, error: unknown) => void,
): Promise<T> {
  const timeLimitMs = options.timeLimitMs ?? defaultTimeLimitMs;
  const baseDelayMs = options.baseDelayMs ?? 20;
  const maxDelayMs = options.maxDelayMs ?? 500;
  const sleep = options.sleep ?? defaultSleep;
  const elapsed = options.elapsed ?? (() => performance.now());
  const random = options.random ?? Math.random;
  const deadline = elapsed() + timeLimitMs;
  for (let number = 1; ; number += 1) {
    try {
      return await attempt(number);
    } catch (error) {
      const code = conflictCode(error);
      if (code === undefined) throw error;
      // Exponential backoff with full jitter, so retrying callers spread out.
      const ceiling = Math.min(maxDelayMs, baseDelayMs * 2 ** (number - 1));
      const wait = Math.floor(random() * ceiling);
      // Don't make the caller wait for an attempt that would start too late.
      if (elapsed() + wait >= deadline) throw giveUp(number, error);
      onRetry?.(number, code, error);
      await sleep(wait);
    }
  }
}

export function createTransactionRunner(
  source: ConnectionSource,
  options: TransactionOptions = {},
): TransactionRunner {
  const timeLimitMs = options.timeLimitMs ?? defaultTimeLimitMs;
  const forced = new Set(options.forcedConflicts ?? []);
  if (!(timeLimitMs >= 0 && timeLimitMs < Infinity)) {
    throw new RangeError("timeLimitMs must be a finite number of at least 0");
  }
  for (const name of forced) checkName(name);

  async function attempt<T>(name: string, number: number, fn: (tx: Tx) => Promise<T>) {
    const connection = await source.connect();
    let destroy = false;
    try {
      await connection.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
      const tx: Tx = {
        query: <Row extends Record<string, unknown>>(text: string, values?: unknown[]) =>
          connection.query(text, values) as Promise<QueryResult<Row>>,
      };
      const result = await fn(tx);
      if (number === 1 && forced.has(name)) throw new ForcedConflictError(name);
      const commit = await connection.query("COMMIT");
      if (commit.command === "ROLLBACK") throw new TransactionAbortedError(name);
      return result;
    } catch (error) {
      try {
        await connection.query("ROLLBACK");
      } catch {
        // The connection is broken; don't return it to the pool.
        destroy = true;
      }
      throw error;
    } finally {
      connection.release(destroy);
    }
  }

  return {
    async write(name, fn) {
      checkName(name);
      return retryConflicts(
        (number) => attempt(name, number, fn),
        (attempts, cause) => new TransactionConflictError(name, attempts, cause),
        options,
        (number, code, error) =>
          options.onRetry?.({
            name,
            attempt: number,
            code,
            forced: error instanceof ForcedConflictError,
          }),
      );
    },
  };
}

function checkName(name: string): void {
  if (!namePattern.test(name)) {
    throw new TypeError(`Transaction names are lower-case codes like "entry.create"`);
  }
}

/**
 * The test mode from the environment: JUDOKISA_FORCE_CONFLICTS is a comma-separated list of
 * transaction names, e.g. "entry.create". Refused outside local and preview (BR-DEV-005).
 */
export function forcedConflictsFromEnv(env: Env): string[] {
  const setting = env["JUDOKISA_FORCE_CONFLICTS"];
  if (setting === undefined || setting.trim() === "") return [];
  assertDevFeatureAllowed(env, "JUDOKISA_FORCE_CONFLICTS");
  const names = setting
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  for (const name of names) checkName(name);
  return names;
}
