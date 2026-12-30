// The retry wrapper for reads outside a transaction (ADR-0003). Aurora DSQL can refuse the next
// query of an open connection with a conflict (OC001) after a table or a right has changed, also
// when the change has already finished. A read changes nothing, so it is simply run again.
//
// Only a statement that clearly just reads is run again. Anything else goes through once: writes
// belong in `createTransactionRunner`. Never wrap the connection of an open transaction, where a
// conflict must restart the whole transaction.
import type pg from "pg";
import { retryConflicts, type RetryOptions } from "./transaction.ts";

/** What can run a read; a `pg` Pool satisfies it. */
export interface Reader {
  query<Row extends pg.QueryResultRow = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<pg.QueryResult<Row>>;
}

/** Still conflicting at the time limit. Callers map it to "try again" (e.g. HTTP 503). */
export class ReadConflictError extends Error {
  readonly attempts: number;
  constructor(attempts: number, cause: unknown) {
    super(`A read still conflicted after ${String(attempts)} attempts`, { cause });
    this.name = "ReadConflictError";
    this.attempts = attempts;
  }
}

/** Also finds a write inside WITH, and row locks. A false match only means no retry. */
const writes = /\b(?:INSERT|UPDATE|DELETE|MERGE|INTO|FOR\s+(?:NO\s+KEY\s+|KEY\s+)?SHARE)\b/i;

export function isRead(sql: string): boolean {
  return /^\s*(?:SELECT|WITH)\b/i.test(sql) && !writes.test(sql);
}

/**
 * Runs reads on `source` and tries them again on conflicts. The default limit is 3 s: one request
 * makes several reads, perhaps also a write, and API Gateway waits 30 s.
 */
export function retryingReads(source: Reader, options: RetryOptions = {}): Reader {
  return {
    query: <Row extends pg.QueryResultRow>(text: string, values?: unknown[]) => {
      const run = () => source.query<Row>(text, values);
      if (!isRead(text)) return run();
      return retryConflicts(run, (attempts, cause) => new ReadConflictError(attempts, cause), {
        timeLimitMs: 3_000,
        ...options,
      });
    },
  };
}
