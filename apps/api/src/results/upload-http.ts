// uploadResults and listResultsUploads (features/results-interface.md §4). What the caller sent and
// what is in the files never reaches a log or an error: those tell codes and places only.
import { isUuidV7 } from "@judokisa/db";
import { requireIfMatch } from "../competitions/managed-http.ts";
import { cursorParam, encodeCursor, badRequest, limitParam } from "../paging.ts";
import { problem, problemCode, type FieldIssue } from "../problem.ts";
import { parseDryRun } from "../registration/create-entries-input.ts";
import type { ApiResult, RequestContext, UploadBody } from "../route.ts";
import { checkResults, type CheckedResults, type ImportWarningCode } from "./import.ts";
import { isWarningCode } from "./plan.ts";
import {
  MAX_RESULT_BYTES,
  readResultFiles,
  RESULT_FILE_NAMES,
  type ReadError,
} from "./read-files.ts";
import { loadUploadCompetition, loadUploads, shownResultSetId } from "./upload-repository.ts";
import { publishUpload, UploadClosed, uploadFacts, uploadState } from "./upload.ts";

/** For the names and boundaries between the files. */
const FORM_BYTES = 64 * 1024;
/** More than one of each file and warning code needs. */
const MAX_PARTS = 20;

/** Which results are shown, as an ETag: `"none"` before the first ones. */
const versionOf = (resultSetId: string | null) => `"${resultSetId ?? "none"}"`;

/** The set that `If-Match` names; an unknown value names no set there is. */
function replacedSet(ifMatch: string): string | null {
  const id = /^"(.*)"$/.exec(ifMatch)?.[1] ?? "";
  return id === "none" ? null : id;
}

export async function uploadScope({ params, services }: RequestContext) {
  const competitionId = params["competitionId"] ?? "";
  if (!isUuidV7(competitionId)) return null;
  const competition = await loadUploadCompetition(services.db, competitionId);
  return competition && uploadFacts(competitionId, competition);
}

export async function uploadResults(context: RequestContext): Promise<ApiResult> {
  const { principal, params, query, ifMatch, upload, log } = context;
  const { db, clock, transactions, files: storage } = context.services;
  // Results clients can't sign in yet (Q61).
  if (principal.kind !== "account" || !upload) throw problem(403, "forbidden");
  const competitionId = params["competitionId"] ?? "";
  const isDryRun = parseDryRun(query);
  const replaces = isDryRun ? null : replacedSet(requireIfMatch(ifMatch));

  const competition = await loadUploadCompetition(db, competitionId);
  if (!competition) throw problem(404, "not_found");
  if (uploadState(principal, competitionId, competition, clock.now()) !== "open") {
    throw problem(409, "results_not_open");
  }
  if (!isDryRun && !storage) throw problem(503, "service_unavailable");

  const { content, acceptedWarnings } = await readForm(upload);
  const read = await readResultFiles(db, competitionId, content);
  if (!read) throw problem(404, "not_found");
  if (!read.ok) throw refused(read.errors);
  const received = { competitionId, results: read.results, warnings: read.warnings };
  const checked = await checkResults(db, received);
  if (!checked) throw problem(404, "not_found");
  if (isDryRun || !storage) {
    const outcome = checked.alreadyShown ? "unchanged" : "would_publish";
    return answer(200, outcome, checked, checked.shownResultSetId);
  }

  try {
    const result = await publishUpload(
      { db, clock, transactions, log, files: storage },
      principal,
      content,
      { ...received, replaces, acceptedWarnings },
    );
    switch (result.outcome) {
      case "published":
        return answer(201, "published", checked, result.resultSetId);
      case "unchanged":
        return answer(200, "unchanged", checked, result.resultSetId);
      case "competition_not_found":
        throw problem(404, "not_found");
      case "warnings_not_accepted":
        throw problem(422, "warnings_not_accepted", {
          errors: result.codes.map((code) => ({
            pointer: "/acceptedWarnings",
            code: problemCode(code),
          })),
        });
      case "replaced_by_another":
        throw problem(412, "version_mismatch", {
          headers: { etag: versionOf(await shownResultSetId(db, competitionId)) },
        });
    }
  } catch (error) {
    if (!(error instanceof UploadClosed)) throw error;
    throw error.state === "not_open" ? problem(409, "results_not_open") : problem(403, "forbidden");
  }
}

function answer(
  status: 200 | 201,
  outcome: "would_publish" | "published" | "unchanged",
  { counts, warnings, unlinkedCompetitors }: CheckedResults,
  resultSetId: string | null,
): ApiResult {
  const version = versionOf(resultSetId);
  return {
    status,
    headers: { etag: version },
    body: { outcome, version, counts, warnings, unlinkedCompetitors },
  };
}

const refused = (errors: readonly ReadError[]) =>
  problem(422, "results_files_refused", {
    errors: errors.map(({ code, file, item }) => ({
      pointer: "",
      code: problemCode(code),
      params: { file: file === null ? null : problemCode(file), item },
    })),
  });

interface UploadForm {
  readonly content: ReadonlyMap<string, Uint8Array>;
  readonly acceptedWarnings: readonly ImportWarningCode[];
}

/** The form's `files`, by names from our own list only, and `acceptedWarnings`. */
async function readForm(upload: UploadBody): Promise<UploadForm> {
  const contentType = upload.contentType ?? "";
  if (!/^multipart\/form-data\s*;/i.test(contentType)) {
    throw problem(415, "unsupported_media_type");
  }
  const bytes = await upload.read(MAX_RESULT_BYTES + FORM_BYTES);
  if (bytes === null) throw refused([{ code: "files_too_large", file: null, item: null }]);
  let parts: [string, string | File][];
  try {
    const response = new Response(Buffer.from(bytes), { headers: { "content-type": contentType } });
    // Deprecated for bodies without a size limit, as it holds them in memory. This one is limited.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    parts = [...(await response.formData())];
  } catch {
    // The error's own message could quote the body.
    throw problem(400, "malformed_request");
  }
  if (parts.length > MAX_PARTS) {
    throw problem(422, "validation_failed", {
      errors: [{ pointer: "", code: problemCode("too_many_parts"), params: { max: MAX_PARTS } }],
    });
  }

  const content = new Map<string, Uint8Array>();
  const acceptedWarnings: ImportWarningCode[] = [];
  const errors: FieldIssue[] = [];
  let [fileCount, warningCount] = [0, 0];
  for (const [field, value] of parts) {
    if (field === "files") {
      const pointer = `/files/${String(fileCount++)}`;
      const name = typeof value === "string" ? "" : value.name;
      if (typeof value === "string" || !RESULT_FILE_NAMES.includes(name)) {
        errors.push({ pointer, code: problemCode("unknown_file") });
      } else if (content.has(name)) {
        errors.push({ pointer, code: problemCode("duplicate") });
      } else {
        content.set(name, new Uint8Array(await value.arrayBuffer()));
      }
    } else if (field === "acceptedWarnings") {
      const pointer = `/acceptedWarnings/${String(warningCount++)}`;
      if (isWarningCode(value)) acceptedWarnings.push(value);
      else errors.push({ pointer, code: problemCode("invalid_value") });
    } else {
      throw problem(422, "unknown_field");
    }
  }
  if (errors.length > 0) throw problem(422, "validation_failed", { errors });
  return { content, acceptedWarnings };
}

export async function listResultsUploads({
  principal,
  params,
  query,
  services: { db, clock },
}: RequestContext): Promise<ApiResult> {
  const competitionId = params["competitionId"] ?? "";
  const now = clock.now();
  const limit = limitParam(query);
  const [publishedAt, id] = cursorParam(query, [competitionId], 2, now) ?? [];
  const after = publishedAt === undefined || id === undefined ? null : { publishedAt, id };
  if (after && (Number.isNaN(Date.parse(after.publishedAt)) || !isUuidV7(after.id))) {
    throw badRequest();
  }
  const competition = await loadUploadCompetition(db, competitionId);
  if (!competition) throw problem(404, "not_found");
  const rows = await loadUploads(db, competitionId, after, limit + 1);
  const items = rows.slice(0, limit);
  const last = rows.length > limit ? items.at(-1) : undefined;
  return {
    body: {
      items: items.map((row) => ({
        id: row.id,
        publishedAt: row.publishedAt.toISOString(),
        publishedBy: row.publishedBy === null ? null : { name: row.publishedBy },
        isShown: row.isShown,
        counts: row.report.counts,
        warnings: row.report.warnings,
      })),
      nextCursor: last
        ? encodeCursor([competitionId], [last.publishedAt.toISOString(), last.id], now)
        : null,
      uploadState: uploadState(principal, competitionId, competition, now),
    },
  };
}
