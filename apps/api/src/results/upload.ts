// Results uploaded in the browser (features/results-interface.md, BR-RES-015 to BR-RES-026): who may
// upload and when, and keeping the files of what is published. Checking and publishing are in
// import.ts, as for every source.
import {
  authorize,
  type AccountPrincipal,
  type Principal,
  type ResourceFacts,
} from "@judokisa/authz";
import { uuidv7Generator, type Tx } from "@judokisa/db";
import { errorFields, logId } from "@judokisa/log";
import { finnishDate } from "../competitions/calendar.ts";
import type { FileStorage } from "../storage/storage.ts";
import {
  importResults,
  type ImportOutcome,
  type ImportRequest,
  type ImportServices,
  type ReceivedUpload,
} from "./import.ts";
import { RESULT_FILE_NAMES } from "./read-files.ts";
import {
  claimUnkeptFiles,
  deleteUnkeptFiles,
  insertStoredFiles,
  keepStoredFiles,
  loadUnkeptFiles,
  loadUploadCompetition,
  type StoredFiles,
  type UploadCompetition,
} from "./upload-repository.ts";

export interface UploadServices extends ImportServices {
  readonly files: FileStorage;
}

/** No request lasts nearly this long, so files that are older and not kept belong to nobody. */
const LEFT_BEHIND_MS = 60 * 60 * 1000;

/** The scope facts of a competition's uploads (authorization.md §5.1). */
export const uploadFacts = (
  competitionId: string,
  { status }: UploadCompetition,
): ResourceFacts => ({
  competitionId,
  competitionEnded: status === "completed" || status === "cancelled",
});

/** `ended`: the caller could upload until the competition was completed or cancelled. */
export type UploadState = "open" | "not_open" | "ended" | "not_allowed";

/** Whether the caller can upload now (BR-RES-015, BR-RES-016). */
export function uploadState(
  principal: Principal,
  competitionId: string,
  competition: UploadCompetition,
  now: Date,
): UploadState {
  const facts = uploadFacts(competitionId, competition);
  const decision = authorize(principal, "results.upload", facts);
  if (!decision.allowed) return decision.reason === "competition_ended" ? "ended" : "not_allowed";
  const { status, startsOn } = competition;
  const isOpen = status === "completed" || (status === "published" && finnishDate(now) >= startsOn);
  return isOpen ? "open" : "not_open";
}

/** The caller could no longer upload when the results were to be shown. */
export class UploadClosed extends Error {
  override name = "UploadClosed";
  readonly state: UploadState;
  constructor(state: UploadState) {
    super(state);
    this.state = state;
  }
}

/** Publishes the results and keeps their files (BR-RES-026). Throws UploadClosed. */
export async function publishUpload(
  services: UploadServices,
  principal: AccountPrincipal,
  content: ReadonlyMap<string, Uint8Array>,
  request: Omit<ImportRequest, "uploadedByAccountId" | "upload" | "via">,
): Promise<ImportOutcome> {
  const outcome = await importResults(services, {
    ...request,
    uploadedByAccountId: principal.accountId,
    via: "upload",
    upload: receivedUpload(services, principal, request.competitionId, content),
  });
  if (outcome.outcome === "published") await removeLeftFiles(services);
  return outcome;
}

function receivedUpload(
  services: UploadServices,
  principal: AccountPrincipal,
  competitionId: string,
  content: ReadonlyMap<string, Uint8Array>,
): ReceivedUpload {
  const { clock, db, files, transactions, log } = services;
  const id = uuidv7Generator(clock)();
  const storageKey = `results/${competitionId}/${id}`;
  const names = [...content.keys()];
  return {
    // The row first: whatever happens next, it tells which files there may be.
    store: async () => {
      await transactions.write("results.store_files", (tx) =>
        insertStoredFiles(tx, { id, competitionId, storageKey, now: clock.now() }),
      );
      for (const name of names) {
        await files.put(`${storageKey}/${name}`, content.get(name) ?? new Uint8Array());
      }
      return storageKey;
    },
    // The competition can have been completed since the request was authorized.
    publish: async (tx: Tx, uploadId: string) => {
      const now = clock.now();
      const competition = await loadUploadCompetition(tx, competitionId);
      const state = competition
        ? uploadState(principal, competitionId, competition, now)
        : "not_allowed";
      if (state !== "open") throw new UploadClosed(state);
      await keepStoredFiles(tx, { id, uploadId, now });
    },
    discard: async () => {
      try {
        await removeFiles(services, await loadUnkeptFiles(db, { id }));
      } catch (error) {
        // `removeLeftFiles` tries again.
        log.warn("results.files_left", { resultFilesId: logId(id), ...errorFields(error) });
      }
    },
  };
}

/**
 * The row is claimed first, so that an upload that is still running can't keep files that are being
 * removed (BR-RES-026). It goes last, so that a failure leaves it to try again by.
 */
async function removeFiles(
  { clock, files, transactions }: UploadServices,
  unkept: readonly StoredFiles[],
): Promise<void> {
  for (const { id, storageKey } of unkept) {
    const isClaimed = await transactions.write("results.claim_files", (tx) =>
      claimUnkeptFiles(tx, { id, now: clock.now() }),
    );
    if (!isClaimed) continue;
    for (const name of RESULT_FILE_NAMES) await files.remove(`${storageKey}/${name}`);
    await transactions.write("results.forget_files", (tx) => deleteUnkeptFiles(tx, id));
  }
}

/** Removes the files that uploads of any competition left when they stopped half-way. */
async function removeLeftFiles(services: UploadServices): Promise<void> {
  const { clock, db, log } = services;
  try {
    const storedBefore = new Date(clock.now().getTime() - LEFT_BEHIND_MS);
    await removeFiles(services, await loadUnkeptFiles(db, { storedBefore }));
  } catch (error) {
    log.warn("results.files_left", errorFields(error));
  }
}
