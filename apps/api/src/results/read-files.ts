// Where Judokisa takes in result files: nothing else in the backend imports the adapter
// (features/results-judoshiai-files.md BR-RES-029).
import {
  FILE_NAMES,
  MAX_BYTES,
  readJudoshiaiFiles,
  type ReadError,
  type ReadResult,
} from "@judokisa/results/judoshiai";
import type { Database } from "../route.ts";

export type { ReadError };
export const RESULT_FILE_NAMES: readonly string[] = FILE_NAMES;
/** Of all files of an upload (BR-RES-017). */
export const MAX_RESULT_BYTES = MAX_BYTES;

/**
 * The results in the files of one export, by file name, checked to be of the competition's dates.
 * Null when there is no such competition.
 */
export async function readResultFiles(
  db: Database,
  competitionId: string,
  files: ReadonlyMap<string, Uint8Array>,
): Promise<ReadResult | null> {
  const { rows } = await db.query<{ first: string; last: string }>(
    `SELECT starts_on::text AS first, ends_on::text AS last FROM competitions WHERE id = $1`,
    [competitionId],
  );
  return rows[0] ? readJudoshiaiFiles(files, { dates: rows[0] }) : null;
}
