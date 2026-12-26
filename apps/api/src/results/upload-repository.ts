// SQL of the results uploads: who and when, and the files that are kept of them.
import type { Tx } from "@judokisa/db";
import type { ImportCounts, ImportWarning } from "./plan.ts";

export interface UploadCompetition {
  readonly status: "draft" | "published" | "cancelled" | "completed";
  /** The first day, YYYY-MM-DD. */
  readonly startsOn: string;
}

export async function loadUploadCompetition(
  db: Tx,
  competitionId: string,
): Promise<UploadCompetition | null> {
  const { rows } = await db.query<UploadCompetition & Record<string, unknown>>(
    `SELECT status, starts_on::text AS "startsOn" FROM competitions WHERE id = $1`,
    [competitionId],
  );
  return rows[0] ?? null;
}

export async function shownResultSetId(db: Tx, competitionId: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT current_result_set_id AS id FROM competition_results WHERE competition_id = $1",
    [competitionId],
  );
  return rows[0]?.id ?? null;
}

export interface UploadRow {
  readonly id: string;
  readonly publishedAt: Date;
  /** Null for a local import. */
  readonly publishedBy: string | null;
  readonly report: { readonly counts: ImportCounts; readonly warnings: readonly ImportWarning[] };
  readonly isShown: boolean;
}

/** Newest first, from after the given one. */
export async function loadUploads(
  db: Tx,
  competitionId: string,
  after: { readonly publishedAt: string; readonly id: string } | null,
  limit: number,
): Promise<UploadRow[]> {
  const { rows } = await db.query<Omit<UploadRow, "report"> & { report: string }>(
    `SELECT u.id, u.received_at AS "publishedAt", u.report,
            p.first_name || ' ' || p.last_name AS "publishedBy",
            s.id IS NOT NULL AS "isShown"
       FROM results_uploads u
       LEFT JOIN accounts a ON a.id = u.uploaded_by_account_id
       LEFT JOIN persons p ON p.id = a.person_id
       LEFT JOIN competition_results s ON s.competition_id = u.competition_id
                                      AND s.current_result_set_id = u.result_set_id
      WHERE u.competition_id = $1 AND u.status = 'processed'
        AND ($2::timestamptz IS NULL OR u.received_at < $2::timestamptz
             OR (u.received_at = $2::timestamptz AND u.id < $3::uuid))
      ORDER BY u.received_at DESC, u.id DESC
      LIMIT $4`,
    [competitionId, after?.publishedAt ?? null, after?.id ?? null, limit],
  );
  return rows.map((row) => ({ ...row, report: JSON.parse(row.report) as UploadRow["report"] }));
}

export interface StoredFiles {
  readonly id: string;
  readonly storageKey: string;
}

export async function insertStoredFiles(
  tx: Tx,
  { id, storageKey, competitionId, now }: StoredFiles & { competitionId: string; now: Date },
): Promise<void> {
  await tx.query(
    `INSERT INTO result_files (id, competition_id, storage_key, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $4)`,
    [id, competitionId, storageKey, now],
  );
}

/**
 * Marks them as the files of a published upload, so that they are never removed. Throws when their
 * removal has started (`claimUnkeptFiles`).
 */
export async function keepStoredFiles(
  tx: Tx,
  { id, uploadId, now }: { id: string; uploadId: string; now: Date },
): Promise<void> {
  const { rowCount } = await tx.query(
    `UPDATE result_files SET results_upload_id = $2, kept_at = $3, updated_at = $3
      WHERE id = $1 AND removal_started_at IS NULL`,
    [id, uploadId, now],
  );
  if (rowCount !== 1) throw new Error("The files of the results upload are gone");
}

/** Files that are not kept: these ones, or the oldest that were stored before the given time. */
export async function loadUnkeptFiles(
  db: Tx,
  which: { readonly id: string } | { readonly storedBefore: Date },
): Promise<StoredFiles[]> {
  const { rows } = await db.query<StoredFiles & Record<string, unknown>>(
    `SELECT id, storage_key AS "storageKey" FROM result_files
      WHERE kept_at IS NULL AND ${"id" in which ? "id = $1" : "created_at < $1"}
      ORDER BY created_at LIMIT 20`,
    ["id" in which ? which.id : which.storedBefore],
  );
  return rows;
}

/** Takes files that are not kept to be removed: after this they can't be kept. False if they are. */
export async function claimUnkeptFiles(
  tx: Tx,
  { id, now }: { id: string; now: Date },
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `UPDATE result_files SET removal_started_at = $2, updated_at = $2
      WHERE id = $1 AND kept_at IS NULL`,
    [id, now],
  );
  return rowCount === 1;
}

export async function deleteUnkeptFiles(tx: Tx, id: string): Promise<void> {
  await tx.query("DELETE FROM result_files WHERE id = $1 AND kept_at IS NULL", [id]);
}
