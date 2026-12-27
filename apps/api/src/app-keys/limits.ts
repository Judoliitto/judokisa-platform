// The limits of each app key (features/open-api.md BR-API-022): 600 requests in any 5 minutes, of which
// at most 30 competitor searches. Every running copy of the API counts in the same table.
//
// Each counted request is a row of its own. Requests at the same time therefore never write the same
// row, which Aurora DSQL would refuse, and none waits for another. They don't see each other's rows
// either, so a few over the limit can pass when many are sent at once. Requests sent one after another
// are counted exactly. A refused request isn't counted.
import { uuidv7Generator, type Tx } from "@judokisa/db";
import type { Database, Services } from "../route.ts";

export const WINDOW_MS = 5 * 60 * 1000;
export const MAX_REQUESTS = 600;
export const MAX_COMPETITOR_SEARCHES = 30;

export interface CountedRequest {
  readonly credentialId: string;
  readonly isCompetitorSearch: boolean;
}

/** `retryAfter` is in whole seconds: a request sent then is within the limit again. */
export type LimitDecision =
  { readonly allowed: true } | { readonly allowed: false; readonly retryAfter: number };

/** Counts the request, or tells when to try again. Throws if it can't be counted. */
export type RequestCounter = (request: CountedRequest) => Promise<LimitDecision>;

export function requestCounter({
  clock,
  transactions,
}: Pick<Services, "clock" | "transactions">): RequestCounter {
  const nextId = uuidv7Generator(clock);
  return ({ credentialId, isCompetitorSearch }) => {
    const now = clock.now();
    const id = nextId();
    return transactions.write("app_key.count_request", async (tx) => {
      if (await insertWithinLimits(tx, { id, credentialId, isCompetitorSearch, now })) {
        return { allowed: true };
      }
      const freeAt = await freeAgainAt(tx, { credentialId, isCompetitorSearch, now });
      const seconds = Math.ceil((freeAt.getTime() - now.getTime()) / 1000);
      return { allowed: false, retryAfter: Math.max(1, seconds) };
    });
  };
}

interface Counted extends CountedRequest {
  readonly now: Date;
}

const windowStart = (now: Date) => new Date(now.getTime() - WINDOW_MS);

/** One statement, which reads at most the key's own rows of the last 5 minutes from an index. */
async function insertWithinLimits(tx: Tx, request: Counted & { id: string }): Promise<boolean> {
  const { rowCount } = await tx.query(
    `INSERT INTO app_requests (id, app_credential_id, is_competitor_search, created_at)
     SELECT $1::uuid, $2::uuid, $3::boolean, $4::timestamptz
     FROM (
       SELECT count(*) AS requests, count(*) FILTER (WHERE is_competitor_search) AS searches
       FROM app_requests WHERE app_credential_id = $2::uuid AND created_at > $5::timestamptz
     ) AS recent
     WHERE requests < $6::int AND (NOT $3::boolean OR searches < $7::int)`,
    [
      request.id,
      request.credentialId,
      request.isCompetitorSearch,
      request.now,
      windowStart(request.now),
      MAX_REQUESTS,
      MAX_COMPETITOR_SEARCHES,
    ],
  );
  return rowCount === 1;
}

/** When enough requests are 5 minutes old: the later time if both limits are reached. */
async function freeAgainAt(tx: Tx, request: Counted): Promise<Date> {
  const limits = [
    { searchesOnly: false, max: MAX_REQUESTS },
    ...(request.isCompetitorSearch ? [{ searchesOnly: true, max: MAX_COMPETITOR_SEARCHES }] : []),
  ];
  let freeAt = request.now.getTime();
  for (const { searchesOnly, max } of limits) {
    // Of the newest `max`, the oldest: when it leaves the window, one fewer than `max` are left.
    const { rows } = await tx.query<{ at: Date }>(
      `SELECT created_at AS at FROM app_requests
       WHERE app_credential_id = $1 AND created_at > $2 AND (NOT $3::boolean OR is_competitor_search)
       ORDER BY created_at DESC LIMIT 1 OFFSET $4`,
      [request.credentialId, windowStart(request.now), searchesOnly, max - 1],
    );
    if (rows[0]) freeAt = Math.max(freeAt, rows[0].at.getTime() + WINDOW_MS);
  }
  return new Date(freeAt);
}

/** IDs that one run holds in memory. A key at its limit all day makes about 170,000 rows. */
const MAX_OLD_REQUESTS = 500_000;

/**
 * Rows no count reads any more. The `retention` job deletes them; what is over `max` waits for its
 * next run. IDs are in time order, so the oldest rows come first and are read by the primary key.
 */
export async function findOldRequests(
  db: Database,
  now: Date,
  max = MAX_OLD_REQUESTS,
): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM app_requests WHERE created_at <= $1 ORDER BY id LIMIT $2",
    [windowStart(now), max],
  );
  return rows.map(({ id }) => id);
}

export async function lockOldRequests(tx: Tx, ids: readonly string[], now: Date) {
  const { rows } = await tx.query<{ id: string }>(
    "SELECT id FROM app_requests WHERE id = ANY($1::uuid[]) AND created_at <= $2 FOR UPDATE",
    [ids, windowStart(now)],
  );
  return rows;
}

export async function deleteRequests(tx: Tx, ids: readonly string[]): Promise<void> {
  await tx.query("DELETE FROM app_requests WHERE id = ANY($1::uuid[])", [ids]);
}
