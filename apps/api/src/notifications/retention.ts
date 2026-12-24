// BR-NTF-011: which addresses of the outbox are erased, and how. The job is jobs/retention.ts.
import type { Tx } from "@judokisa/db";
import type { Database } from "../route.ts";
import { addressKeptMs, holdMs } from "./outbox.ts";

/**
 * Finished 30 days ago, or stored 30 days ago and still waiting. $1 is that time. A waiting row
 * changed after $2 may be in a sender's hold, so it is left to a later run. No sender claims a
 * row this old again, so it can't stay out of reach.
 */
const isDue = `((finished_at <= $1 AND recipient_email IS NOT NULL)
  OR (status = 'queued' AND created_at <= $1 AND (next_attempt_at <= $3 OR updated_at <= $2)))`;
const dueParams = (now: Date) => [
  new Date(now.getTime() - addressKeptMs),
  new Date(now.getTime() - holdMs),
  now,
];

export async function findAddressesToErase(db: Database, now: Date): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM outbound_messages WHERE ${isDue} ORDER BY id`,
    dueParams(now),
  );
  return rows.map((row) => row.id);
}

export async function lockAddressesToErase(tx: Tx, ids: readonly string[], now: Date) {
  const { rows } = await tx.query<{ id: string; status: string }>(
    `SELECT id, status FROM outbound_messages
      WHERE id = ANY($4::uuid[]) AND ${isDue} ORDER BY id FOR UPDATE`,
    [...dueParams(now), ids],
  );
  return rows;
}

/** Erases the addresses. A message that still waits is given up. The rest of the row stays. */
export async function eraseAddresses(tx: Tx, ids: readonly string[], now: Date): Promise<void> {
  await tx.query(
    `UPDATE outbound_messages
        SET recipient_email = NULL,
            status = CASE WHEN status = 'queued' THEN 'failed' ELSE status END,
            next_attempt_at = NULL, finished_at = COALESCE(finished_at, $2), updated_at = $2
      WHERE id = ANY($1::uuid[])`,
    [ids, now],
  );
}
