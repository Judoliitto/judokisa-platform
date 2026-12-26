// The one import service (features/results-interface.md, BR-RES-029): saves neutral results of any
// source, links them to entries and makes them the shown ones. An upload and the local command
// both use it, so that they check and save alike.
//
// A set is written in batches while nobody reads it, and one short transaction then shows it
// (BR-RES-024). Two imports at the same time write sets of their own; the later one to publish
// finds that the results it was to replace are no longer shown, and gives up.
import { uuidv7Generator, type Clock, type TransactionRunner, type Tx } from "@judokisa/db";
import { errorFields, logId, type Logger } from "@judokisa/log";
import type { CompetitionResults, ResultsWarning } from "@judokisa/results";
import { appendAudit } from "../audit.ts";
import type { Database } from "../route.ts";
import {
  planImport,
  type ImportCounts,
  type ImportPlan,
  type ImportWarning,
  type ImportWarningCode,
  type UnlinkedCompetitor,
} from "./plan.ts";
import {
  deleteSeededBatch,
  deleteSetBatch,
  holdResultSet,
  insertBatch,
  insertResultSet,
  isShownSet,
  loadCompetitionFacts,
  loadShownResults,
  otherResultSets,
  recordUpload,
  resultRows,
  showResultSet,
} from "./repository.ts";

export type { ImportCounts, ImportWarning, ImportWarningCode, UnlinkedCompetitor } from "./plan.ts";

export interface ImportServices {
  readonly db: Database;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
  readonly log: Logger;
}

export interface ReceivedResults {
  readonly competitionId: string;
  readonly results: CompetitionResults;
  /** What the adapter warned about. */
  readonly warnings: readonly ResultsWarning[];
}

export interface CheckedResults {
  readonly counts: ImportCounts;
  readonly warnings: readonly ImportWarning[];
  readonly unlinkedCompetitors: readonly UnlinkedCompetitor[];
  /** The set shown now, to give as `replaces`. Null when the competition shows none. */
  readonly shownResultSetId: string | null;
  /** Publishing would change nothing (BR-RES-025). */
  readonly alreadyShown: boolean;
}

export interface ImportRequest extends ReceivedResults {
  /** The set that these results replace, as the caller last saw it; null for none. */
  readonly replaces: string | null;
  readonly acceptedWarnings: readonly ImportWarningCode[];
  /** Null for a local import. */
  readonly uploadedByAccountId: string | null;
  /** Without it, what was received isn't kept (BR-RES-031). */
  readonly upload?: ReceivedUpload;
  /** For the audit log. */
  readonly via: string;
}

/** What was received, kept only if its results are published (BR-RES-026). */
export interface ReceivedUpload {
  /** Stores it and gives its storage key. Called once it is certain that something would change. */
  store(): Promise<string>;
  /** Runs in the transaction that shows the results. Throws to stop it: nothing is then shown. */
  publish(tx: Tx, uploadId: string): Promise<void>;
  /** The results weren't published. Never throws. */
  discard(): Promise<void>;
}

export type ImportOutcome =
  | { readonly outcome: "published"; readonly resultSetId: string; readonly uploadId: string }
  /** These results are shown already. */
  | { readonly outcome: "unchanged"; readonly resultSetId: string }
  | { readonly outcome: "competition_not_found" }
  | { readonly outcome: "warnings_not_accepted"; readonly codes: readonly ImportWarningCode[] }
  /** Others than `replaces` are shown. */
  | { readonly outcome: "replaced_by_another" };

/** What an import would do. Changes nothing. Null when there is no such competition. */
export async function checkResults(
  db: Database,
  { competitionId, results, warnings }: ReceivedResults,
): Promise<CheckedResults | null> {
  const facts = await loadCompetitionFacts(db, competitionId);
  if (!facts) return null;
  const plan = planImport(results, warnings, facts);
  return {
    counts: plan.counts,
    warnings: plan.warnings,
    unlinkedCompetitors: plan.unlinkedCompetitors,
    shownResultSetId: facts.shown?.resultSetId ?? null,
    alreadyShown: facts.shown?.contentHash === plan.contentHash,
  };
}

/** Publishes the results in place of everything that the competition has (BR-RES-023). */
export async function importResults(
  services: ImportServices,
  request: ImportRequest,
): Promise<ImportOutcome> {
  const { db, clock, log } = services;
  const { competitionId, replaces } = request;
  const facts = await loadCompetitionFacts(db, competitionId);
  if (!facts) return { outcome: "competition_not_found" };
  const plan = planImport(request.results, request.warnings, facts);
  const settled = settledBy(facts.shown, plan, replaces);
  if (settled) return settled;
  const codes = [...new Set(plan.warnings.map(({ code }) => code))].filter(
    (code) => !request.acceptedWarnings.includes(code),
  );
  if (codes.length > 0) return { outcome: "warnings_not_accepted", codes };

  const nextId = uuidv7Generator(clock);
  const resultSetId = nextId();
  const undo = async () => {
    await removeSets(services, [resultSetId]);
    await request.upload?.discard();
  };
  let published: Published | Settled;
  try {
    const storageKey = (await request.upload?.store()) ?? null;
    published = (await writeSet(services, competitionId, plan, resultSetId, nextId))
      ? await publishSet(services, request, plan, { resultSetId, storageKey, nextId })
      : { outcome: "replaced_by_another" };
  } catch (error) {
    await undo();
    throw error;
  }
  if (published.outcome !== "published") {
    await undo();
    return published;
  }

  log.info("results.published", {
    competitionId: logId(competitionId),
    resultSetId: logId(resultSetId),
    uploadId: logId(published.uploadId),
    ...plan.counts,
  });
  await removeSets(services, published.obsolete, competitionId);
  return { outcome: "published", resultSetId, uploadId: published.uploadId };
}

type Settled = Extract<ImportOutcome, { outcome: "unchanged" | "replaced_by_another" }>;
interface Published {
  readonly outcome: "published";
  readonly uploadId: string;
  readonly obsolete: readonly string[];
}

/** The outcome when there is nothing to publish; null when there is. */
function settledBy(
  shown: { resultSetId: string; contentHash: string | null } | null,
  plan: ImportPlan,
  replaces: string | null,
): Settled | null {
  if (shown?.contentHash === plan.contentHash) {
    return { outcome: "unchanged", resultSetId: shown.resultSetId };
  }
  return (shown?.resultSetId ?? null) === replaces ? null : { outcome: "replaced_by_another" };
}

/** False when another import has published and removed this set meanwhile. */
async function writeSet(
  { transactions, clock }: ImportServices,
  competitionId: string,
  plan: ImportPlan,
  id: string,
  nextId: () => string,
): Promise<boolean> {
  const now = clock.now();
  await transactions.write("results.start", (tx) =>
    insertResultSet(tx, { id, competitionId, source: plan.source, now }),
  );
  for (const batch of resultRows(plan, { id, competitionId, now, nextId })) {
    const written = await transactions.write("results.write", async (tx) => {
      if (!(await holdResultSet(tx, id, now))) return false;
      await insertBatch(tx, batch);
      return true;
    });
    if (!written) return false;
  }
  return true;
}

function publishSet(
  { transactions, clock }: ImportServices,
  request: ImportRequest,
  plan: ImportPlan,
  set: { resultSetId: string; storageKey: string | null; nextId: () => string },
): Promise<Published | Settled> {
  const { resultSetId, storageKey, nextId } = set;
  const { competitionId, uploadedByAccountId } = request;
  const [showId, newUploadId] = [nextId(), nextId()];
  return transactions.write("results.publish", async (tx) => {
    const settled = settledBy(await loadShownResults(tx, competitionId), plan, request.replaces);
    if (settled) return settled;
    const now = clock.now();
    if (!(await holdResultSet(tx, resultSetId, now))) return { outcome: "replaced_by_another" };
    await showResultSet(tx, { id: showId, competitionId, resultSetId, now });
    const uploadId = await recordUpload(tx, {
      id: newUploadId,
      competitionId,
      resultSetId,
      uploadedByAccountId,
      appClientId: null,
      contentHash: plan.contentHash,
      storageKey,
      report: { counts: plan.counts, warnings: plan.warnings },
      now,
    });
    await request.upload?.publish(tx, uploadId);
    await appendAudit(tx, {
      occurredAt: now,
      actorAccountId: uploadedByAccountId,
      via: request.via,
      action: "results_published",
      entityType: "results_upload",
      entityId: uploadId,
      before: { resultSetId: request.replaces },
      after: { competitionId, resultSetId },
    });
    // Whatever began before this moment was to replace the results that are now gone, so no
    // import can still publish any of these.
    const obsolete = await otherResultSets(tx, competitionId, resultSetId);
    return { outcome: "published", uploadId, obsolete };
  });
}

/**
 * Removes sets that aren't shown and, for `seededOf`, the competition's seeded results. A failure
 * only leaves rows that nobody reads: the next import that publishes removes them.
 */
async function removeSets(
  { transactions, log }: ImportServices,
  ids: readonly string[],
  seededOf?: string,
): Promise<void> {
  try {
    // A set can be shown although publishing it failed: the answer to the commit was lost.
    const removeBatch = async (tx: Tx, id: string) =>
      (await isShownSet(tx, id)) || (await deleteSetBatch(tx, id));
    for (const id of ids) {
      while (!(await transactions.write("results.remove", (tx) => removeBatch(tx, id))));
    }
    if (seededOf === undefined) return;
    while (!(await transactions.write("results.remove", (tx) => deleteSeededBatch(tx, seededOf))));
  } catch (error) {
    log.warn("results.remove_failed", errorFields(error));
  }
}
