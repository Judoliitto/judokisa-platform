// The results of the demo competition (sample-data.md §2.8) on staging, after its sample data. They
// go through the same reader and import service as an upload. The local stack has the same results
// from bin/import-demo-results.ts. The environment is checked by whoever calls this.
import { demoCompetition } from "@judokisa/db";
import { createLogger } from "@judokisa/log";
import { checkResults, importResults, type ImportServices } from "./import.ts";
import { readResultFiles, RESULT_FILE_NAMES } from "./read-files.ts";

export { RESULT_FILE_NAMES };

/**
 * Publishes the results unless the competition shows some already: a tester's own stay until the
 * next reset. Returns the number of classes published. Throws with a code only, never a value.
 */
export async function loadSampleResults(
  { db, transactions, clock }: Omit<ImportServices, "log">,
  files: ReadonlyMap<string, Uint8Array>,
): Promise<number> {
  const { rows } = await db.query<{ id: string }>("SELECT id FROM competitions WHERE slug = $1", [
    demoCompetition,
  ]);
  const competitionId = rows[0]?.id;
  if (competitionId === undefined) throw new SampleResultsError("no_competition");
  const read = await readResultFiles(db, competitionId, files);
  if (!read?.ok) throw new SampleResultsError("files_refused");
  const received = { competitionId, results: read.results, warnings: read.warnings };
  const checked = await checkResults(db, received);
  if (!checked) throw new SampleResultsError("no_competition");
  if (checked.shownResultSetId !== null) return 0;

  const { outcome } = await importResults(
    // The caller logs the count.
    { db, transactions, clock, log: createLogger({ sink: () => undefined }) },
    {
      ...received,
      replaces: null,
      acceptedWarnings: checked.warnings.map(({ code }) => code),
      uploadedByAccountId: null,
      via: "sample_data",
    },
  );
  if (outcome !== "published") throw new SampleResultsError(outcome);
  return checked.counts.classes;
}

/** Its message is a code. */
export class SampleResultsError extends Error {
  override name = "SampleResultsError";
}
